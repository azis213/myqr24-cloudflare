import { fixtureTariffs } from "../mocks/adminFixtures";
import { usesFixtureData } from "../services/tagContentView";
import { apiGet } from "./client";
import type { TagType, TariffModel } from "./types";
import { parseTariffs } from "../tariff/model";

/**
 * Tarife laden (Umsetzungsplan T4).
 *
 * Die Antwort wird geprüft, bevor sie gerendert wird: Ohne Stufen gibt es
 * keine Karten und **keine** Default-Preise (Matrix 5.5).
 */

export class TariffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TariffError";
  }
}

export async function fetchTariffs(art?: TagType, fetchImpl: typeof fetch = fetch): Promise<TariffModel> {
  if (usesFixtureData()) {
    const { model } = parseTariffs(fixtureTariffs);
    if (!model) throw new TariffError("Die Tarif-Konfiguration ist unvollständig.");
    return model;
  }

  const response = await apiGet<unknown>("/api/v1/tariffs", { art, schema: 2 }, fetchImpl);
  const { model, error } = parseTariffs(response);
  if (!model) {
    throw new TariffError(
      error === "missing_tiers"
        ? "Für diese TAG-Art ist kein Tarif hinterlegt."
        : "Die Tarif-Konfiguration konnte nicht gelesen werden.",
    );
  }
  return model;
}
