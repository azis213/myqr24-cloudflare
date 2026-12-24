/**
 * Eingabeprüfung für den Claim-Fall (Refinement E13, Spezifikation § 5.6).
 *
 * Der Server entscheidet endgültig; hier wird nur normalisiert und offensichtlich
 * Unvollständiges abgefangen, damit der Button nicht ins Leere läuft.
 */

/** Dieselbe Form wie der Edge-Router: 6, 8 oder 10 Base36-Zeichen. */
export const TAG_ID_PATTERN = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;

export function normalizeTagId(value: string): string {
  return value.trim().toLowerCase();
}

/** Die Plattform erlaubt nur Ziffern; Leerzeichen aus der Karte sind erlaubt. */
export function normalizePin(value: string): string {
  return value.replace(/\D/g, "");
}

export type ClaimVariant = "claim" | "add";

export interface ClaimInputErrors {
  tagId?: string;
  pin?: string;
}

export interface ValidateClaimInputArgs {
  tagId: string;
  pin: string;
  /** `claim` verlangt eine PIN, `add` erlaubt eine offene Range ohne PIN. */
  variant: ClaimVariant;
}

export function validateClaimInput({ tagId, pin, variant }: ValidateClaimInputArgs): ClaimInputErrors {
  const errors: ClaimInputErrors = {};

  if (!TAG_ID_PATTERN.test(tagId)) {
    errors.tagId = "Die TAG-Kennung hat 6, 8 oder 10 Zeichen (Ziffern und Buchstaben).";
  }

  if (variant === "claim" && pin.length === 0) {
    errors.pin = "Bitte gib die Claim-PIN ein.";
  }

  if (pin.length > 0 && (pin.length < 4 || pin.length > 20)) {
    errors.pin = "Die PIN hat 4 bis 20 Ziffern.";
  }

  return errors;
}
