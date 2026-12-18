import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { PaymentReceipt, TagListItem } from "../../api/types";
import { PaymentsView, type PaymentsViewProps } from "./PaymentsView";

const noop = () => undefined;

const receipt: PaymentReceipt = {
  intentId: "intent-1",
  tagId: "2c8x1r",
  product: "tier",
  tier: "comfort",
  amountCents: 1500,
  currency: "EUR",
  status: "succeeded",
  simulated: true,
  createdAt: "2026-12-12T09:00:00Z",
  settledAt: "2026-12-12T09:01:00Z",
};

const draft: TagListItem = {
  tagId: "2c8x1r",
  art: "dynamic-link",
  displayName: "Hundehalsband",
  status: "draft",
  tier: "comfort",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
  action: "pay",
};

const render = (props: Partial<PaymentsViewProps> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/payments"]}>
      <PaymentsView drafts={[]} onPay={noop} receipts={[]} simulated {...props} />
    </MemoryRouter>,
  );

describe("PaymentsView", () => {
  it("kennzeichnet die Simulation sichtbar", () => {
    const html = render();
    expect(html).toContain("Staging: Zahlungen werden simuliert");
    expect(html).toContain("Belege");
  });

  it("bietet offene Zahlungen mit klarer Aktion an", () => {
    const html = render({ drafts: [draft] });

    expect(html).toContain("Offene Zahlungen");
    expect(html).toContain("Hundehalsband");
    expect(html).toContain("Bezahlen (Simulation)");
    expect(html).toContain("2C8X1R");
  });

  it("nennt bei manueller Freischaltung keinen Simulator", () => {
    const html = render({ drafts: [draft], simulated: false });
    expect(html).toContain("Freischaltung anfragen");
    expect(html).not.toContain("Bezahlen (Simulation)");
    expect(html).not.toContain("Staging: Zahlungen werden simuliert");
  });

  it("zeigt Belege mit Betrag, Status und Kennzeichen", () => {
    const html = render({ receipts: [receipt] });

    expect(html).toContain("SIMULATION");
    expect(html).toContain("bezahlt");
    expect(html).toContain('href="/accounts/tags/2c8x1r"');
    expect(html).toMatch(/15[\s\u00a0]€/);
  });

  it("erklärt den leeren Zustand", () => {
    expect(render()).toContain("Noch keine Belege");
  });

  it("zeigt die Rückmeldung nach der Zahlung", () => {
    expect(render({ message: { tone: "ok", text: "Der TAG ist jetzt aktiv." } })).toContain("jetzt aktiv");
    const error = render({ message: { tone: "error", text: "Zahlung fehlgeschlagen." } });
    expect(error).toContain('role="alert"');
    expect(error).toContain("Zahlung fehlgeschlagen.");
  });
});
