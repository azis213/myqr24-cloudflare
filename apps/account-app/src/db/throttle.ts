/**
 * Anfrage-Limits je Aktion und IP-Hash (Spezifikation 5.14).
 *
 * Die rohe IP-Adresse wird nie gespeichert: der Schlüssel ist ein Hash aus
 * IP und UTC-Tag. Ein Fenster beginnt beim ersten Treffer.
 */
export interface ThrottleRow {
  throttle_key: string;
  window_start: string;
  request_count: number;
  updated_at: string;
}

export interface ThrottleResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface ThrottleInput {
  key: string;
  windowSeconds: number;
  max: number;
  nowMillis: number;
}

export async function consumeThrottle(
  db: D1Database,
  input: ThrottleInput,
): Promise<ThrottleResult> {
  const now = new Date(input.nowMillis).toISOString();
  const windowMillis = input.windowSeconds * 1000;

  const row = await db
    .prepare(
      `SELECT throttle_key, window_start, request_count, updated_at
         FROM auth_request_throttles
        WHERE throttle_key = ?1`,
    )
    .bind(input.key)
    .first<ThrottleRow>();

  if (!row) {
    await db
      .prepare(
        `INSERT INTO auth_request_throttles (throttle_key, window_start, request_count, updated_at)
         VALUES (?1, ?2, 1, ?2)`,
      )
      .bind(input.key, now)
      .run();

    return { allowed: true, retryAfterSeconds: 0 };
  }

  const windowStartMillis = Date.parse(row.window_start);
  const windowExpired =
    !Number.isFinite(windowStartMillis) || input.nowMillis - windowStartMillis >= windowMillis;

  if (windowExpired) {
    await db
      .prepare(
        `UPDATE auth_request_throttles
            SET window_start = ?2, request_count = 1, updated_at = ?2
          WHERE throttle_key = ?1`,
      )
      .bind(input.key, now)
      .run();

    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (row.request_count >= input.max) {
    const remainingMillis = windowStartMillis + windowMillis - input.nowMillis;

    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMillis / 1000)),
    };
  }

  await db
    .prepare(
      `UPDATE auth_request_throttles
          SET request_count = request_count + 1, updated_at = ?2
        WHERE throttle_key = ?1`,
    )
    .bind(input.key, now)
    .run();

  return { allowed: true, retryAfterSeconds: 0 };
}
