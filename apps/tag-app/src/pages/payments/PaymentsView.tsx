import { Link } from "react-router-dom";
import type { PaymentReceipt, TagListItem } from "../../api/types";
import { formatPrice } from "../../tariff/model";
import { receiptStatusLabel } from "../../api/payments";
import { formatDate } from "../tags/TagCard";
import "../../styles/payments.css";

/**
 * Belege und offene Zahlungen (Umsetzungsplan T7).
 *
 * In Staging trägt jeder simulierte Beleg das Kennzeichen `SIMULATION`; die
 * Aktionen heißen „Bezahlen (Simulation)" und laufen über den echten
 * Fulfillment-Pfad. Produktiv gibt es hier keinen Simulator-Link.
 */

export interface PaymentsViewProps {
  receipts: PaymentReceipt[];
  drafts: TagListItem[];
  simulated: boolean;
  busyTagId?: string;
  message?: { tone: "ok" | "error"; text: string };
  onPay: (tag: TagListItem) => void;
}

export function PaymentsView({ receipts, drafts, simulated, busyTagId, message, onPay }: PaymentsViewProps) {
  return (
    <section className="admin-page payments-page">
      <p className="eyebrow">Zahlungen</p>
      <h1>Belege</h1>
      <p>Jeder Kauf ist ein Beleg mit Betrag, Laufzeit und Kennzeichen. Es gibt kein Abo.</p>

      {simulated && (
        <p className="payments-simulation-note" role="note">
          Staging: Zahlungen werden simuliert. Es wird kein Geld bewegt.
        </p>
      )}

      {message && (
        <p className={message.tone === "ok" ? "payments-ok" : "wizard-error"} role={message.tone === "ok" ? "status" : "alert"}>
          {message.text}
        </p>
      )}

      {drafts.length > 0 && (
        <section className="payments-section" aria-labelledby="payments-open">
          <h2 id="payments-open">Offene Zahlungen</h2>
          <ul className="payments-open">
            {drafts.map((tag) => (
              <li key={tag.tagId}>
                <div>
                  <strong>{tag.displayName}</strong>
                  <span>
                    {tag.tagId.toUpperCase()} · {tag.tier}
                  </span>
                </div>
                <button
                  className="button button-primary"
                  disabled={busyTagId === tag.tagId}
                  onClick={() => onPay(tag)}
                  type="button"
                >
                  {busyTagId === tag.tagId ? "Wird bezahlt …" : simulated ? "Bezahlen (Simulation)" : "Freischaltung anfragen"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="payments-section" aria-labelledby="payments-receipts">
        <h2 id="payments-receipts">Alle Belege</h2>
        {receipts.length === 0 ? (
          <p className="admin-note">Noch keine Belege. Beim Kauf eines Tarifs entsteht hier ein Eintrag.</p>
        ) : (
          <div className="payments-table-scroll">
            <table className="payments-table">
              <thead>
                <tr>
                  <th scope="col">Datum</th>
                  <th scope="col">TAG</th>
                  <th scope="col">Produkt</th>
                  <th scope="col">Betrag</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((receipt) => (
                  <tr key={receipt.intentId}>
                    <td>{formatDate(receipt.createdAt)}</td>
                    <td>
                      <Link to={`/accounts/tags/${receipt.tagId}`}>{receipt.tagId.toUpperCase()}</Link>
                    </td>
                    <td>
                      {receipt.product}
                      {receipt.tier ? ` · ${receipt.tier}` : ""}
                      {receipt.simulated ? <span className="chip chip--ghost">SIMULATION</span> : null}
                    </td>
                    <td>{formatPrice(receipt.amountCents, receipt.currency)}</td>
                    <td>{receiptStatusLabel(receipt.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
