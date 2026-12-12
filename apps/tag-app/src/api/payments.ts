import { apiFetch, apiGet } from "./client";
import type { PaymentReceipt, TagTier } from "./types";

/**
 * Zahlungen (Umsetzungsplan T7).
 *
 * Der Client sendet beim Kauf **nur** Produkt und Stufe. Betrag, Währung und
 * Beleg kommen aus der API; der Simulator ist nur auf Staging aktiv.
 */

export async function fetchPayments(fetchImpl: typeof fetch = fetch): Promise<PaymentReceipt[]> {
  const response = await apiGet<{ items?: PaymentReceipt[] }>("/api/v1/payments", undefined, fetchImpl);
  return Array.isArray(response.items) ? response.items : [];
}

export interface PurchaseResponse {
  intentId: string;
  amountCents: number;
  currency: string;
  provider: "simulator" | "manual";
  redirectUrl?: string;
  message?: string;
}

export async function purchase(
  tagId: string,
  tier: TagTier,
  fetchImpl: typeof fetch = fetch,
): Promise<PurchaseResponse> {
  return apiFetch<PurchaseResponse>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/purchase`,
    { method: "POST", body: { product: "tier", tier } },
    fetchImpl,
  );
}

export type SimulationCase = "succeeded" | "declined" | "pending" | "canceled";

export async function simulatePayment(
  intentId: string,
  simulationCase: SimulationCase,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: string; outcome: string }> {
  return apiFetch<{ status: string; outcome: string }>(
    "/api/v1/payments/simulate",
    { method: "POST", body: { intentId, case: simulationCase } },
    fetchImpl,
  );
}

const STATUS_LABELS: Record<PaymentReceipt["status"], string> = {
  created: "angelegt",
  pending: "wird geprüft",
  succeeded: "bezahlt",
  declined: "abgelehnt",
  canceled: "abgebrochen",
  refunded: "erstattet",
};

export function receiptStatusLabel(status: PaymentReceipt["status"]): string {
  return STATUS_LABELS[status] ?? status;
}
