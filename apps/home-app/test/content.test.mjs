import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.mjs";
import { FAQ, PRESETS, TIERS } from "../src/content.mjs";

const DIST = join(APP_ROOT, "dist");
const html = (page) => readFileSync(join(DIST, page), "utf8");

describe("Inhalte (AC-08, AC-10, AC-11, AC-33…AC-39)", () => {
  it("zeigt die Preisleiter mit sechs Stufen in der richtigen Reihenfolge", () => {
    const content = html("de/index.html");
    const ladder = content.slice(content.indexOf('class="price-ladder"'));

    expect(TIERS.map((tier) => tier.name)).toEqual([
      "Free",
      "Starter",
      "Standard",
      "Comfort",
      "Premium",
      "All Inclusive",
    ]);
    expect(TIERS.map((tier) => tier.price)).toEqual([0, 5, 10, 15, 20, 50]);

    let cursor = -1;

    for (const tier of TIERS) {
      const index = ladder.indexOf(`>${tier.name}<`, cursor);
      expect(index, `${tier.name} fehlt in der Leiste`).toBeGreaterThan(cursor);
      cursor = index;
    }

    expect(ladder).toContain("0 €");
    expect(ladder).toContain("50 €");
  });

  it("nennt Laufzeit, Verlängerung und Kulanz", () => {
    const home = html("de/index.html");
    const pricing = html("de/preise/index.html");

    expect(home).toContain("24 Monate");
    expect(pricing).toContain("36 Monate");
    expect(pricing).toContain("90 Tage Kulanz");
    expect(pricing).toMatch(/kein Abo/i);
    expect(pricing).toContain("keine automatische Abbuchung");
  });

  it("beschreibt das Free-Modell mit seinen Grenzen", () => {
    const pricing = html("de/preise/index.html");

    expect(pricing).toContain("10 TAGs");
    expect(pricing).toContain("genau ein aktiver Test-Slot");
    expect(pricing).toContain("kein Download");
    expect(pricing).toContain("14 Tage");
  });

  it("zeigt alle vier Presets", () => {
    const content = html("de/index.html");

    for (const preset of PRESETS) {
      expect(content).toContain(preset.title.replace(/&/g, "&amp;"));
    }
  });

  it("beantwortet acht häufige Fragen", () => {
    const home = html("de/index.html");
    const help = html("de/hilfe/index.html");

    expect(FAQ).toHaveLength(8);
    expect((home.match(/class="faq-item"/g) ?? []).length).toBe(8);
    expect((help.match(/class="faq-item"/g) ?? []).length).toBe(8);

    for (const entry of FAQ) {
      expect(home).toContain(entry.q.replace(/&/g, "&amp;"));
    }
  });

  it("benennt beide Regionen und die Trennung der Daten", () => {
    const content = html("de/regionen/index.html");

    expect(content).toContain("Europa");
    expect(content).toContain("Welt");
    expect(content).toContain("keinen automatischen Wechsel");
  });

  it("nennt die Erweiterungen ohne Laufzeit-Reset", () => {
    const content = html("de/preise/index.html");

    expect(content).toContain("Speicher-Paket");
    expect(content).toContain("Laufzeit-Verlängerung");
    expect(content).toContain("Event-Boost");
    expect(content).toContain("Free-TAGs können erst nach einem Stufenkauf erweitern");
  });

  it("kennzeichnet fehlende Betreiberangaben offen", () => {
    const imprint = html("de/impressum/index.html");

    expect(imprint).toContain("Betreiberangaben fehlen noch");
    expect(imprint).toContain("OPERATOR_NAME");
  });

  it("erklärt den Ablauf von Claim-PIN und Übergabe", () => {
    const content = html("de/funktionen/claim-uebergabe/index.html");

    expect(content).toContain("Claim-PIN");
    expect(content).toContain("Übergabe");
    expect(content).toContain("Die ID bleibt unverändert");
    expect(content).toContain("Laufzeit des TAGs weiter");
  });
});
