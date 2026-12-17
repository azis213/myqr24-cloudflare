import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "react-router-dom";
import {
  DEFAULT_SESSION_TTL_SECONDS,
  SESSION_TTL_OPTIONS,
  fetchTagAccess,
  removeTagPin,
  saveTagPin,
  type TagAccessConfig,
} from "../../../../api/access";
import { ApiError } from "../../../../api/client";
import "../../../../styles/detail.css";

/**
 * Reiter „Zugriff“ im TAG-Detail (Spezifikation 1.2, §7.8): Der Owner setzt die
 * Gäste-PIN und bestimmt die Sitzungsdauer. Ein PIN-Wechsel beendet alle
 * PIN-Sitzungen sofort; Geräte können sich danach mit der neuen PIN erneut
 * freischalten, ohne neu zu scannen.
 */

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; config: TagAccessConfig };

export function TagAccessPage() {
  const { tagId = "" } = useParams();
  const normalized = tagId.toLowerCase();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [pin, setPin] = useState("");
  const [ttlSeconds, setTtlSeconds] = useState<number>(DEFAULT_SESSION_TTL_SECONDS);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const config = await fetchTagAccess(normalized);
      setState({ kind: "ready", config });
      setTtlSeconds(config.sessionTtlSeconds);
    } catch (error) {
      setState({
        kind: "error",
        message: error instanceof ApiError ? error.message : "Der Gastzugang konnte nicht geladen werden.",
      });
    }
  }, [normalized]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pin && !/^[0-9]{4,20}$/.test(pin)) {
      setNotice("Die PIN braucht 4 bis 20 Ziffern.");
      return;
    }
    setBusy(true);
    setNotice(undefined);
    try {
      const config = await saveTagPin(normalized, { ...(pin ? { pin } : {}), sessionTtlSeconds: ttlSeconds });
      setState({ kind: "ready", config });
      setNotice(pin ? "PIN gespeichert. Alle Gäste-Sitzungen wurden beendet." : "Sitzungsdauer gespeichert.");
      setPin("");
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setNotice(undefined);
    try {
      const config = await removeTagPin(normalized);
      setState({ kind: "ready", config });
      setNotice("PIN entfernt. Alle Gäste-Sitzungen und Scan-Quittungen sind widerrufen.");
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Der PIN konnte nicht entfernt werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tag-access-page">
      <section className="panel" data-panel="access">
        <header className="panel-head">
          <h2>Gastzugang (PIN)</h2>
          <span className="chip chip--ghost">Zugriff</span>
        </header>

        {state.kind === "loading" && <p className="empty-state">Gastzugang wird geladen …</p>}

        {state.kind === "error" && (
          <>
            <p className="error-text" role="alert">{state.message}</p>
            <button className="button button-secondary" onClick={() => void load()} type="button">Erneut versuchen</button>
          </>
        )}

        {state.kind === "ready" && (
          <>
            <dl className="access-status">
              <div>
                <dt>Schutz</dt>
                <dd>{state.config.protectionMode === "pin_required" ? "PIN erforderlich" : state.config.protectionMode}</dd>
              </div>
              <div>
                <dt>PIN</dt>
                <dd>{state.config.pinConfigured ? "aktiv" : "nicht gesetzt"}</dd>
              </div>
              <div>
                <dt>Sitzung gültig für</dt>
                <dd>
                  {SESSION_TTL_OPTIONS.find((option) => option.value === state.config.sessionTtlSeconds)?.label
                    ?? `${state.config.sessionTtlSeconds} s`}
                </dd>
              </div>
            </dl>

            {state.config.protectionMode !== "pin_required" && (
              <p className="panel-hint">
                Dieses TAG ist derzeit nicht PIN-geschützt. Ein PIN lässt sich erst setzen, wenn der
                Schutzmodus auf „PIN erforderlich“ steht.
              </p>
            )}

            <form className="access-form" onSubmit={save}>
              <label htmlFor="guest-pin">Neue Gäste-PIN (4–20 Ziffern)</label>
              <input
                autoComplete="new-password"
                id="guest-pin"
                inputMode="numeric"
                onChange={(event) => setPin(event.target.value)}
                placeholder="leer lassen, um die PIN zu behalten"
                type="password"
                value={pin}
              />

              <label htmlFor="guest-ttl">Sitzung gültig für</label>
              <select
                id="guest-ttl"
                onChange={(event) => setTtlSeconds(Number(event.target.value))}
                value={ttlSeconds}
              >
                {SESSION_TTL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>

              <div className="access-actions">
                <button className="button button-primary" disabled={busy} type="submit">
                  {busy ? "Speichern läuft …" : pin ? "Speichern & Gäste abmelden" : "Sitzungsdauer speichern"}
                </button>
                <button className="button button-secondary" disabled={busy || !state.config.pinConfigured} onClick={() => void remove()} type="button">
                  PIN entfernen
                </button>
              </div>
            </form>

            {notice && <p className="hint" role="status">{notice}</p>}
            <p className="panel-hint">
              Ein PIN-Wechsel beendet alle laufenden Gäste-Sitzungen sofort. Geräte mit gespeichertem
              Scan können sich danach mit der neuen PIN erneut freischalten, ohne neu zu scannen.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
