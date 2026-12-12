import { useCallback, useEffect, useState } from "react";
import type { PaymentReceipt, TagListItem } from "../../api/types";
import { fetchPayments, purchase, simulatePayment } from "../../api/payments";
import { fetchTags } from "../../api/tags";
import { ApiError } from "../../api/client";
import { PaymentsView } from "./PaymentsView";

/**
 * Zahlungen und offene Käufe (Umsetzungsplan T7).
 *
 * „Bezahlen" legt einen Intent an und lässt ihn auf Staging sofort erfolgreich
 * simulieren – derselbe Fulfillment-Pfad wie beim echten Anbieter.
 */

type Message = { tone: "ok" | "error"; text: string } | undefined;

export interface PaymentsPageProps {
  loadReceipts?: typeof fetchPayments;
  loadDrafts?: typeof fetchTags;
  buy?: typeof purchase;
  simulate?: typeof simulatePayment;
  simulated?: boolean;
}

export function PaymentsPage({
  loadReceipts = fetchPayments,
  loadDrafts = fetchTags,
  buy = purchase,
  simulate = simulatePayment,
  simulated = import.meta.env.VITE_PAYMENT_MODE !== "manual",
}: PaymentsPageProps) {
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [drafts, setDrafts] = useState<TagListItem[]>([]);
  const [busyTagId, setBusyTagId] = useState<string>();
  const [message, setMessage] = useState<Message>();

  const load = useCallback(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [list, open] = await Promise.all([loadReceipts(), loadDrafts({ status: ["draft"] })]);
        if (cancelled) return;
        setReceipts(list);
        setDrafts(open.items.filter((item) => item.status === "draft"));
      } catch {
        if (!cancelled) setMessage({ tone: "error", text: "Die Belege konnten nicht geladen werden." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadReceipts, loadDrafts]);

  useEffect(() => load(), [load]);

  const pay = async (tag: TagListItem) => {
    setBusyTagId(tag.tagId);
    setMessage(undefined);
    try {
      const intent = await buy(tag.tagId, tag.tier);
      if (simulated) {
        await simulate(intent.intentId, "succeeded");
        setMessage({ tone: "ok", text: `Der TAG ${tag.tagId.toUpperCase()} ist jetzt aktiv.` });
      } else {
        setMessage({ tone: "ok", text: "Die Freischaltung wurde angefragt." });
      }
      load();
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof ApiError ? error.message : "Die Zahlung konnte nicht abgeschlossen werden.",
      });
    } finally {
      setBusyTagId(undefined);
    }
  };

  return (
    <PaymentsView
      busyTagId={busyTagId}
      drafts={drafts}
      message={message}
      onPay={(tag) => void pay(tag)}
      receipts={receipts}
      simulated={simulated}
    />
  );
}
