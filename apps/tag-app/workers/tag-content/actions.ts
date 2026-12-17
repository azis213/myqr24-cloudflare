import type { Principal } from "./limits";

/**
 * Servergelieferte Fähigkeiten eines Elements (Spezifikation 1.2, §8.4).
 *
 * Der Client entscheidet **nie** selbst, ob ein Upload-Knopf erscheint: Die API
 * wertet die Template-Regel (`payload.actions`) gegen den effektiven Prinzipal
 * und die Restkapazität aus. Fehlt die Regel oder ist sie deaktiviert, gilt
 * fail-closed.
 */

const PRINCIPALS = new Set<Principal>(["scanner", "guest", "owner"]);

export type AfterUpload = "quarantine" | "ready";

export interface UploadRule {
  enabled: boolean;
  principals: Principal[];
  acceptedTypes: string[];
  maxItemsPerPrincipal?: number;
  maxFileSizeMb?: number;
  afterUpload: AfterUpload;
  guestScope: "ownOnly" | "any";
}

export interface ElementActions {
  upload?: {
    allowed: boolean;
    afterUpload: AfterUpload;
    maxItems?: number;
    maxFileSizeMb?: number;
  };
  delete?: {
    allowed: boolean;
    ownOnly: boolean;
  };
  moderate?: {
    allowed: boolean;
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function principalList(value: unknown): Principal[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is Principal => typeof entry === "string" && PRINCIPALS.has(entry as Principal));
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** Liest die Upload-Regel aus der Element-Nutzlast; `null` heißt „kein Upload". */
export function uploadRule(payload: unknown): UploadRule | null {
  const actions = record(record(payload)?.actions);
  const upload = record(actions?.upload);
  if (!upload || upload.enabled !== true) return null;
  return {
    enabled: true,
    principals: principalList(upload.principals),
    acceptedTypes: Array.isArray(upload.acceptedTypes)
      ? upload.acceptedTypes.filter((entry): entry is string => typeof entry === "string")
      : ["image"],
    ...(positiveInteger(upload.maxItemsPerPrincipal) ? { maxItemsPerPrincipal: positiveInteger(upload.maxItemsPerPrincipal)! } : {}),
    ...(positiveInteger(upload.maxFileSizeMb) ? { maxFileSizeMb: positiveInteger(upload.maxFileSizeMb)! } : {}),
    afterUpload: upload.afterUpload === "ready" ? "ready" : "quarantine",
    guestScope: upload.guestScope === "ownOnly" ? "ownOnly" : "any",
  };
}

/**
 * Maximale Item-Zahl des Elements aus den Slots (gedeckelt auf 64).
 * Dient der Restkapazität für `upload.allowed`.
 */
export function slotCapacity(payload: unknown): number {
  const slots = record(payload)?.slots;
  if (!Array.isArray(slots)) return 0;
  let max = 0;
  for (const slot of slots) {
    const value = record(slot)?.max;
    if (typeof value === "number" && Number.isSafeInteger(value) && value > max) max = value;
  }
  return Math.min(64, max);
}

/** Fähigkeiten je Prinzipal; `remaining` ist die freie Item-Kapazität. */
export function elementActions(payload: unknown, principal: Principal, remaining = Number.POSITIVE_INFINITY): ElementActions {
  const actions = record(record(payload)?.actions);
  const result: ElementActions = {};

  const upload = uploadRule(payload);
  if (upload) {
    const allowed = upload.principals.includes(principal) && remaining > 0;
    result.upload = {
      allowed,
      afterUpload: upload.afterUpload,
      ...(upload.maxItemsPerPrincipal ? { maxItems: upload.maxItemsPerPrincipal } : {}),
      ...(upload.maxFileSizeMb ? { maxFileSizeMb: upload.maxFileSizeMb } : {}),
    };
  }

  const remove = record(actions?.delete);
  if (remove && remove.enabled === true) {
    result.delete = {
      allowed: principalList(remove.principals).includes(principal),
      ownOnly: remove.guestScope === "ownOnly",
    };
  }

  // Moderation ist Owner-Sache; sie ist nicht Teil der Designer-Regel.
  result.moderate = { allowed: principal === "owner" };
  return result;
}

/** Darf dieser Prinzipal überhaupt hochladen (Upload-Regel + Restkapazität)? */
export function canUpload(payload: unknown, principal: Principal, remaining: number): UploadRule | null {
  const rule = uploadRule(payload);
  if (!rule || !rule.principals.includes(principal) || remaining <= 0) return null;
  return rule;
}
