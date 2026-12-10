/**
 * E-Mail-Normalisierung (Spezifikation 5.3): getrimmt, kleingeschrieben,
 * ASCII, genau ein `@`, Domain mit Punkt. Kein DNS-Lookup.
 */
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export const EMAIL_MAX_LENGTH = 254;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const value = raw.trim().toLowerCase();

  if (value.length < 3 || value.length > EMAIL_MAX_LENGTH) {
    return null;
  }

  if (!EMAIL_PATTERN.test(value)) {
    return null;
  }

  return value;
}
