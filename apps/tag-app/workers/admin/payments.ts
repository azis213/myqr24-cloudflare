import { requireAccount, requireOwner, type AdminAuthEnv } from "./auth";
import { fail, json, notFound, readJsonBody } from "./http";

/**
 * Kauf und simulierte Zahlung (Umsetzungsplan T7, Spezifikation §9).
 *
 * Der Client sendet **nur** Produkt und Stufe – nie einen Preis. Betrag und
 * `config_version` kommen aus KV und werden im Intent eingefroren. Der
 * Simulator benutzt denselben Fulfillment-Pfad wie später der Anbieter:
 * Event schreiben (idempotent) → Intent setzen → Entitlement + Status.
 */

export interface PaymentEnv extends AdminAuthEnv {
  TAG_CONFIG?: KVNamespace;
  PAYMENT_MODE?: string;
  now?: () => Date;
  randomId?: () => string;
}

interface PriceDoc {
  configVersion?: unknown;
  tiers?: Array<{ id?: unknown; price?: unknown; termMonths?: unknown }>;
  addons?: Array<{ id?: unknown; price?: unknown }>;
}

interface IntentRow {
  intent_id: string;
  status: string;
  tag_id: string;
  tier: string | null;
  addon_id: string | null;
  amount_cents: number;
  config_version: number;
}

const ALLOWED_PRODUCTS = ["tier", "upgrade", "renewal", "storage_pack", "duration_extension", "event_boost"] as const;
const SIMULATION_CASES = ["succeeded", "declined", "pending", "canceled"] as const;

function defaults(env: PaymentEnv) {
  return { now: env.now?.() ?? new Date(), id: env.randomId ?? (() => crypto.randomUUID()) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function loadPrices(env: PaymentEnv): Promise<PriceDoc | null> {
  if (!env.TAG_CONFIG) return null;
  const priceTiers = await env.TAG_CONFIG.get("price-tiers", "json");
  const addons = await env.TAG_CONFIG.get("addons", "json");
  if (!isRecord(priceTiers)) return null;
  return {
    configVersion: priceTiers.configVersion,
    tiers: Array.isArray(priceTiers.tiers) ? (priceTiers.tiers as PriceDoc["tiers"]) : [],
    addons: isRecord(addons) && Array.isArray(addons.addons) ? (addons.addons as PriceDoc["addons"]) : [],
  };
}

/** Betrag und Laufzeit aus der Konfiguration; `null` heißt „nicht konfiguriert". */
export function priceFor(doc: PriceDoc, tierId: string) {
  const tier = (doc.tiers ?? []).find((entry) => entry.id === tierId);
  if (!tier || typeof tier.price !== "number") return null;
  return {
    amountCents: tier.price,
    termMonths: typeof tier.termMonths === "number" ? tier.termMonths : 24,
    configVersion: typeof doc.configVersion === "number" ? doc.configVersion : 1,
  };
}

/** `POST /api/v1/tags/{tagId}/purchase` */
export async function createPurchase(request: Request, env: PaymentEnv, tagId: string | undefined): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const product =
    typeof body.product === "string" && (ALLOWED_PRODUCTS as readonly string[]).includes(body.product)
      ? body.product
      : "tier";
  const tierId = typeof body.tier === "string" ? body.tier : "";
  const prices = await loadPrices(env);
  if (!prices) return fail(503, "config_invalid", "Die Preis-Konfiguration ist nicht verfügbar.");

  const priced = priceFor(prices, tierId);
  if (!priced) return fail(400, "tier_too_low", "Diese Stufe ist nicht konfiguriert.", "tier");

  const { now, id } = defaults(env);
  const mode = env.PAYMENT_MODE === "simulated" ? "simulated" : "manual";
  const provider = mode === "simulated" ? "simulator" : "manual";
  const intentId = id();
  const createdAt = now.toISOString();

  await env.APP_DB.prepare(
    `INSERT INTO payment_intents (intent_id, account_sub, tag_id, product, tier, addon_id, amount_cents,
       currency, provider, status, config_version, idempotency_key, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, 'EUR', ?7, 'created', ?8, ?9, ?10)`,
  )
    .bind(
      intentId,
      auth.context.identity.sub,
      tagId,
      product,
      tierId,
      priced.amountCents,
      provider,
      priced.configVersion,
      `${tagId}:${tierId}:${product}:${createdAt}`,
      createdAt,
    )
    .run();

  return json(
    {
      intentId,
      amountCents: priced.amountCents,
      currency: "EUR",
      provider,
      ...(mode === "simulated"
        ? { redirectUrl: `/zahlungen?intent=${encodeURIComponent(intentId)}` }
        : { message: "Die Freischaltung erfolgt manuell." }),
    },
    201,
  );
}

interface PaymentEvent {
  eventId: string;
  intentId: string;
  type: "payment.succeeded" | "payment.pending" | "payment.declined" | "payment.canceled";
}

/**
 * Fulfillment: genau ein Weg für Simulator und Anbieter, idempotent über
 * `payment_events.event_id`.
 */
async function applyEvent(
  env: PaymentEnv,
  event: PaymentEvent,
  now: Date,
): Promise<"applied" | "already_applied" | "unknown_intent"> {
  const existing = await env.APP_DB.prepare("SELECT event_id FROM payment_events WHERE event_id = ?1 LIMIT 1")
    .bind(event.eventId)
    .first<{ event_id: string }>();
  if (existing) return "already_applied";

  const intent = await env.APP_DB.prepare(
    "SELECT intent_id, status, tag_id, tier, addon_id, amount_cents, config_version FROM payment_intents WHERE intent_id = ?1 LIMIT 1",
  )
    .bind(event.intentId)
    .first<IntentRow>();
  if (!intent) return "unknown_intent";

  const receivedAt = now.toISOString();
  const status =
    event.type === "payment.succeeded"
      ? "succeeded"
      : event.type === "payment.declined"
        ? "declined"
        : event.type === "payment.canceled"
          ? "canceled"
          : "pending";

  await env.APP_DB.batch([
    env.APP_DB.prepare(
      `INSERT INTO payment_events (event_id, intent_id, type, source, signature_valid, payload, received_at, applied_at)
       VALUES (?1, ?2, ?3, 'simulator', 1, ?4, ?5, ?5)`,
    ).bind(event.eventId, event.intentId, event.type, JSON.stringify({ amountCents: intent.amount_cents }), receivedAt),
    env.APP_DB.prepare("UPDATE payment_intents SET status = ?2, settled_at = ?3 WHERE intent_id = ?1").bind(
      event.intentId,
      status,
      receivedAt,
    ),
  ]);

  if (event.type === "payment.succeeded" && intent.tier) {
    const prices = await loadPrices(env);
    const priced = prices ? priceFor(prices, intent.tier) : null;
    const months = priced?.termMonths ?? 24;
    const validUntil = new Date(now.getTime() + months * 30 * 86_400_000).toISOString();

    await env.APP_DB.batch([
      env.APP_DB.prepare(
        `INSERT INTO tag_entitlements (tag_id, tier, source, config_version, valid_from, valid_until, renewal_count, status)
         VALUES (?1, ?2, 'upgrade', ?3, ?4, ?5, 0, 'active')
         ON CONFLICT(tag_id) DO UPDATE SET tier = excluded.tier, source = excluded.source,
           config_version = excluded.config_version, valid_from = excluded.valid_from,
           valid_until = excluded.valid_until, status = 'active'`,
      ).bind(intent.tag_id, intent.tier, intent.config_version, receivedAt, validUntil),
      env.APP_DB.prepare("UPDATE tag_routing SET status = 'active', tier = ?2, updated_at = ?3 WHERE tag_id = ?1").bind(
        intent.tag_id,
        intent.tier,
        receivedAt,
      ),
    ]);
  }

  return "applied";
}

/** `POST /api/v1/payments/simulate` – nur bei `PAYMENT_MODE=simulated`. */
export async function simulatePayment(request: Request, env: PaymentEnv): Promise<Response> {
  if (env.PAYMENT_MODE !== "simulated") return notFound();

  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  const intentId = typeof body?.intentId === "string" ? body.intentId : "";
  const simulationCase = typeof body?.case === "string" ? body.case : "";
  if (!intentId || !(SIMULATION_CASES as readonly string[]).includes(simulationCase)) {
    return fail(400, "validation_failed", "Bitte intentId und einen gültigen Fall angeben.");
  }

  const intent = await env.APP_DB.prepare("SELECT intent_id, account_sub FROM payment_intents WHERE intent_id = ?1 LIMIT 1")
    .bind(intentId)
    .first<{ intent_id: string; account_sub: string }>();
  if (!intent || intent.account_sub !== auth.context.identity.sub) return notFound();

  const { now, id } = defaults(env);
  const type =
    simulationCase === "succeeded"
      ? "payment.succeeded"
      : simulationCase === "declined"
        ? "payment.declined"
        : simulationCase === "canceled"
          ? "payment.canceled"
          : "payment.pending";

  const outcome = await applyEvent(env, { eventId: id(), intentId, type }, now);
  if (outcome === "unknown_intent") return notFound();

  return json({ status: type.replace("payment.", ""), outcome });
}

/** `GET /api/v1/payments` – Belege des Kontos. */
export async function listPayments(request: Request, env: PaymentEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const rows = await env.APP_DB.prepare(
    `SELECT intent_id, tag_id, product, tier, addon_id, amount_cents, currency, provider, status, created_at, settled_at
       FROM payment_intents WHERE account_sub = ?1 ORDER BY created_at DESC LIMIT 50`,
  )
    .bind(auth.context.identity.sub)
    .all<Record<string, unknown>>();

  return json({
    items: (rows.results ?? []).map((row) => ({
      intentId: row.intent_id,
      tagId: row.tag_id,
      product: row.product,
      ...(row.tier ? { tier: row.tier } : {}),
      ...(row.addon_id ? { addonId: row.addon_id } : {}),
      amountCents: row.amount_cents,
      currency: row.currency,
      status: row.status,
      simulated: row.provider === "simulator",
      createdAt: row.created_at,
      ...(row.settled_at ? { settledAt: row.settled_at } : {}),
    })),
  });
}

