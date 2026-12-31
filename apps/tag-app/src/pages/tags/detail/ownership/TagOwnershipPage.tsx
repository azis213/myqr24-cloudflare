import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  createTagClaimPin,
  fetchTagClaimPin,
  revokeTagClaimPin,
  type TagClaimPinGrant,
} from "../../../../api/tags";
import { ApiError } from "../../../../api/client";
import "../../../../styles/detail.css";

/**
 * Reiter „Besitz & Übergabe“ (Spezifikation §7.3, Tag-Claiming §6.3).
 *
 * Der Owner gibt sein TAG frei: Der Server erzeugt eine 8-stellige Claim-PIN,
 * die **genau einmal** angezeigt wird (gespeichert ist nur der Hash). Bis zum
 * erfolgreichen Claim behält der Owner den Zugriff; „Übergabe abbrechen“
 * widerruft die PIN und nimmt den TAG aus dem Claim-Zustand.
 */

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; configured: boolean; expiresAt?: string };

/** Anzeige des Ablaufs in der Gerätesprache; unbekannte Werte bleiben roh. */
export function handoverDateLabel(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("de-DE");
}

export function TagOwnershipPage() {
  const { tagId = "" } = useParams();
  const normalized = tagId.toLowerCase();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [grant, setGrant] = useState<TagClaimPinGrant>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const status = await fetchTagClaimPin(normalized);
      setState({
        kind: "ready",
        configured: status.configured,
        ...(status.expiresAt ? { expiresAt: status.expiresAt } : {}),
      });
    } catch (error) {
      setState({
        kind: "error",
        message: error instanceof ApiError ? error.message : "Die Übergabe konnte nicht geladen werden.",
      });
    }
  }, [normalized]);

  useEffect(() => {
    void load();
  }, [load]);

  async function start() {
    setBusy(true);
    setNotice(undefined);
    try {
      const created = await createTagClaimPin(normalized);
      setGrant(created);
      setState({ kind: "ready", configured: true, expiresAt: created.expiresAt });
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Die Übergabe konnte nicht freigegeben werden.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setNotice(undefined);
    try {
      await revokeTagClaimPin(normalized);
      setGrant(undefined);
      setState({ kind: "ready", configured: false });
      setNotice("Die Übergabe ist widerrufen. Die Claim-PIN ist ungültig.");
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Die Übergabe konnte nicht widerrufen werden.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(pin: string) {
    try {
      await navigator.clipboard.writeText(pin);
      setNotice("Claim-PIN kopiert.");
    } catch {
      setNotice("Kopieren ist in diesem Browser nicht erlaubt. Notiere die PIN bitte von Hand.");
    }
  }

  return (
    <section className="panel" data-panel="ownership">
      <header className="panel-head">
        <h2>Besitz &amp; Übergabe</h2>
        <span className="chip chip--ghost">Besitz</span>
      </header>

      {state.kind === "loading" && <p className="empty-state">Übergabe wird geladen …</p>}

      {state.kind === "error" && (
        <>
          <p className="error-text" role="alert">
            {state.message}
          </p>
          <button className="button button-secondary" onClick={() => void load()} type="button">
            Erneut versuchen
          </button>
        </>
      )}

      {state.kind === "ready" && (
        <>
          <dl className="access-status">
            <div>
              <dt>Übergabe</dt>
              <dd>{state.configured ? "aktiv" : "nicht freigegeben"}</dd>
            </div>
            {state.expiresAt && (
              <div>
                <dt>PIN gültig bis</dt>
                <dd>{handoverDateLabel(state.expiresAt)}</dd>
              </div>
            )}
          </dl>

          {grant && (
            <div className="panel-hint">
              <p>
                <strong>Claim-PIN:</strong>{" "}
                <code data-testid="handover-pin">{grant.pin}</code>
              </p>
              <p aria-live="polite">
                Diese PIN wird nur einmal angezeigt. Gib sie an die Person weiter, die den TAG übernehmen soll.
              </p>
              <button className="button button-secondary" onClick={() => void copy(grant.pin)} type="button">
                PIN kopieren
              </button>
            </div>
          )}

          <div className="access-actions">
            <button className="button button-primary" disabled={busy} onClick={() => void start()} type="button">
              {busy ? "Einen Moment …" : state.configured ? "Neue Claim-PIN erzeugen" : "TAG abgeben"}
            </button>
            <button
              className="button button-secondary"
              disabled={busy || !state.configured}
              onClick={() => void revoke()}
              type="button"
            >
              Übergabe abbrechen
            </button>
          </div>

          {notice && (
            <p className="hint" role="status">
              {notice}
            </p>
          )}

          <p className="panel-hint">
            Prüfe deine Inhalte, bevor du den TAG abgibst: Inhalte bleiben beim TAG und gehen mit ihm an den neuen
            Besitzer über. Dein Zugriff endet erst, wenn die andere Person die Claim-PIN eingelöst hat.
          </p>
          <p className="panel-hint">
            Der neue Besitzer nutzt „TAG hinzufügen → TAG per Kennung“ und gibt dort Kennung und Claim-PIN ein.
          </p>

          <p>
            <Link className="button button-secondary" to={`/accounts/tags/${normalized}`}>
              ← Zum TAG
            </Link>
          </p>
        </>
      )}
    </section>
  );
}