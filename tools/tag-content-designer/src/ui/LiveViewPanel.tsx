import { useCallback, useEffect, useRef, useState } from "react";
import { TagContentView } from "../render/view";
import { acceptFor, isUploadCandidate } from "../render/view/items";
import type { ViewActionEvent } from "../render/view/types";
import {
  connectSession,
  deleteItem,
  disconnectSession,
  loadLiveView,
  uploadItem,
  type LiveEnvironment,
  type LiveRole,
  type LiveViewResult,
} from "./liveView";

const WIDTHS = [360, 768, 1024] as const;
const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/u;

const formatBytes = (value: number) => `${value.toLocaleString("de-DE")} B`;

/**
 * Tab „Live-TAG": zeigt das **veröffentlichte** TAG in der Benutzeransicht.
 *
 * Gelesen wird über den Dev-Proxy (Secrets bleiben serverseitig), gerendert mit
 * demselben Renderer wie die Ausgabe-Vorschau. Quelle ist das gespeicherte
 * Dokument – heute v2, nach dem Gate v3.
 */
export function LiveViewPanel({
  tagId,
  environment,
  active,
}: {
  tagId: string;
  environment: LiveEnvironment;
  active: boolean;
}) {
  // Testansicht: Owner zeigt alle vorhandenen Knöpfe (Upload, Löschen). Wer nur
  // prüfen will, was Gäste/Scanner sehen, schaltet oben um.
  const [role, setRole] = useState<LiveRole>("owner");
  const [width, setWidth] = useState<number>(WIDTHS[0]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [result, setResult] = useState<LiveViewResult | null>(null);
  const [error, setError] = useState("");
  // PIN-Sitzung: `shared` (Dokumente) ist serverseitig nur mit `pin`-Scope lesbar.
  const [pin, setPin] = useState("");
  const [session, setSession] = useState<{ busy: boolean; message: string; error: string }>({
    busy: false,
    message: "",
    error: "",
  });
  const [pending, setPending] = useState<{ elementId: string; acceptedTypes?: string[]; maxFileSizeMb?: number } | null>(
    null,
  );
  const [action, setAction] = useState<{ busy: boolean; message: string; error: string }>({
    busy: false,
    message: "",
    error: "",
  });
  const requestId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (nextRole: LiveRole) => {
      const normalized = tagId.trim().toLowerCase();
      if (!TAG_ID.test(normalized)) {
        setStatus("error");
        setResult(null);
        setError("Base36-TAG-ID muss 6, 8 oder 10 Zeichen lang sein.");
        return;
      }
      const ticket = requestId.current + 1;
      requestId.current = ticket;
      setStatus("loading");
      setError("");
      try {
        const next = await loadLiveView({ environment, tagId: normalized, role: nextRole });
        if (requestId.current !== ticket) return;
        setResult(next);
        setStatus("ready");
      } catch (caught) {
        if (requestId.current !== ticket) return;
        setResult(null);
        setStatus("error");
        setError(caught instanceof Error ? caught.message : "Unbekannter Fehler beim Laden.");
      }
    },
    [environment, tagId],
  );

  useEffect(() => {
    if (!active) return;
    if (!TAG_ID.test(tagId.trim().toLowerCase())) return;
    // Kurz entprellen: beim Tippen der TAG-ID soll nicht jede Ziffer eine Anfrage auslösen.
    const timer = setTimeout(() => void load(role), 300);
    return () => clearTimeout(timer);
  }, [active, environment, tagId, role, load]);

  const runAction = useCallback(
    async (task: () => Promise<void>, message: string) => {
      setAction({ busy: true, message: "", error: "" });
      try {
        await task();
        setAction({ busy: false, message, error: "" });
        await load(role);
      } catch (caught) {
        setAction({ busy: false, message: "", error: caught instanceof Error ? caught.message : "Aktion fehlgeschlagen." });
      }
    },
    [load, role],
  );

  const handleAction = (event: ViewActionEvent) => {
    const normalized = tagId.trim().toLowerCase();
    if (event.kind === "upload") {
      setPending({
        elementId: event.elementId,
        ...(event.acceptedTypes ? { acceptedTypes: event.acceptedTypes } : {}),
        ...(event.maxFileSizeMb ? { maxFileSizeMb: event.maxFileSizeMb } : {}),
      });
      fileInput.current?.click();
      return;
    }
    if (event.kind === "delete" && event.contentId) {
      void runAction(
        () => deleteItem({ environment, tagId: normalized, contentId: event.contentId! }),
        "Eintrag gelöscht.",
      );
    }
  };

  const handleFile = (files: FileList | null) => {
    const file = files?.[0];
    const target = pending;
    setPending(null);
    if (fileInput.current) fileInput.current.value = "";
    if (!file || !target) return;
    if (!isUploadCandidate(file.name, target.acceptedTypes)) {
      setAction({ busy: false, message: "", error: `Dateityp passt nicht zu diesem Element (${file.name}).` });
      return;
    }
    if (target.maxFileSizeMb && file.size > target.maxFileSizeMb * 1024 * 1024) {
      setAction({ busy: false, message: "", error: `Datei ist größer als ${target.maxFileSizeMb} MiB.` });
      return;
    }
    void runAction(
      () =>
        uploadItem({
          environment,
          tagId: tagId.trim().toLowerCase(),
          elementId: target.elementId,
          file,
        }),
      "Hochgeladen – Ansicht aktualisiert.",
    );
  };

  const connectPin = () => {
    const value = pin.trim();
    if (!value) {
      setSession({ busy: false, message: "", error: "PIN eingeben." });
      return;
    }
    setSession({ busy: true, message: "", error: "" });
    void (async () => {
      try {
        const connected = await connectSession({ environment, tagId: tagId.trim().toLowerCase(), pin: value });
        setPin("");
        setSession({
          busy: false,
          message: connected.mode === "pin" ? "PIN akzeptiert – Dokumente sind lesbar." : "Öffentliche Sitzung aktiv.",
          error: "",
        });
        await load(role);
      } catch (caught) {
        setSession({ busy: false, message: "", error: caught instanceof Error ? caught.message : "PIN-Prüfung fehlgeschlagen." });
      }
    })();
  };

  const forgetPin = () => {
    setSession({ busy: true, message: "", error: "" });
    void (async () => {
      try {
        await disconnectSession({ environment, tagId: tagId.trim().toLowerCase() });
        setSession({ busy: false, message: "Sitzung beendet – Medien brauchen wieder einen PIN.", error: "" });
        await load(role);
      } catch (caught) {
        setSession({ busy: false, message: "", error: caught instanceof Error ? caught.message : "Sitzung konnte nicht beendet werden." });
      }
    })();
  };

  const busy = status === "loading";
  const meta = result?.meta;
  const warnings: string[] = [];
  if (meta?.source === "v3") {
    warnings.push("v3 gespeichert: Die Lese-Route erwartet noch elements[] – Items können fehlen (Gate).");
  }
  if (meta?.warnings.includes("no-elements")) {
    warnings.push("Antwort ohne elements[] – Bilder und Dokumente bleiben leer.");
  }
  const media = meta?.media;
  if (media && !media.available) {
    if (media.reason === "bootstrap_secret_missing") {
      warnings.push(
        "Medien sind hier nicht verfügbar: Das Bootstrap-Secret fehlt (lokal APP_BOOTSTRAP_SECRET_S01, Staging MYQR_STAGING_BOOTSTRAP_SECRET_S01) – Dev-Server danach neu starten.",
      );
    } else if (media.reason === "admin_key_missing") {
      warnings.push("Medien brauchen den Verwaltungs-Key (TAG_TEST_ADMIN_KEY_S01) – ohne ihn lässt sich keine Lese-Session signieren.");
    } else if (media.requiresPin) {
      warnings.push("Dokumente und geteilte Bilder sind serverseitig nur mit PIN lesbar – PIN eingeben und verbinden.");
    } else if (media.mode === "login_required") {
      warnings.push("Medien sind an ein Login gebunden; der Designer kann das nicht nachstellen.");
    } else if (media.mode === "closed") {
      warnings.push("Der TAG ist geschlossen – Medien bleiben gesperrt.");
    } else if (media.reason === "routing_unreadable") {
      warnings.push("Der Routing-Eintrag des TAGs ist nicht lesbar – Medien bleiben Platzhalter.");
    }
  } else if (media?.mode === "pin") {
    warnings.push("Mitglieder-Session aktiv: geteilte Dokumente sind lesbar, solange der PIN stimmt.");
  }
  const showPin = !!media && (media.requiresPin || media.mode === "pin");

  return (
    <div className="live-panel">
      <div className="live-controls">
        <label>
          Rolle
          <select
            aria-label="Live-Rolle"
            value={role}
            disabled={busy}
            onChange={(event) => {
              // Laden übernimmt der Effekt (Rolle steckt im Schlüssel) – so gibt es
              // pro Rollenwechsel genau eine Anfrage.
              setRole(event.target.value as LiveRole);
            }}
          >
            <option value="scanner">Scanner (öffentlich)</option>
            <option value="guest">Gast (geteilt)</option>
            <option value="owner">Owner (alles)</option>
          </select>
        </label>
        <div className="group" role="group" aria-label="Live-Breite">
          {WIDTHS.map((value) => (
            <button
              key={value}
              type="button"
              className={width === value ? "active" : ""}
              aria-pressed={width === value}
              onClick={() => setWidth(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <button type="button" className="secondary" disabled={busy} onClick={() => void load(role)}>
          {busy ? "Lade…" : "Aktualisieren"}
        </button>
      </div>

      {showPin ? (
        <div className="live-controls live-pin">
          <label>
            PIN
            <input
              type="password"
              aria-label="TAG-PIN"
              value={pin}
              maxLength={20}
              autoComplete="off"
              disabled={session.busy}
              onChange={(event) => setPin(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") connectPin();
              }}
            />
          </label>
          <button type="button" className="secondary" disabled={session.busy || pin.trim() === ""} onClick={connectPin}>
            {session.busy ? "Prüfe…" : "Verbinden"}
          </button>
          {media?.mode === "pin" ? (
            <button type="button" className="secondary" disabled={session.busy} onClick={forgetPin}>
              PIN-Sitzung beenden
            </button>
          ) : null}
        </div>
      ) : null}
      {session.message ? (
        <p className="publish-success" role="status">
          {session.message}
        </p>
      ) : null}
      {session.error ? (
        <p className="errorbar publish-error" role="alert">
          {session.error}
        </p>
      ) : null}

      <p className="publish-admin-note">
        Testrolle: <strong>Owner</strong> zeigt alle Knöpfe der veröffentlichten Ansicht. Gäste laden in Galerien hoch
        und löschen nur Eigenes; Scanner sehen keine Aktionen. Fehlen Knöpfe ganz, hat das Dokument keine Aktionen –
        dann im Designer speichern und erneut veröffentlichen. Bilder und Dokumente hängen an der Medien-Session: In
        TAGs mit PIN-Schutz erscheint deshalb das PIN-Feld.
      </p>

      {!tagId.trim() ? (
        <p className="publish-admin-note">
          Base36-TAG-ID im Feld oben eintragen und veröffentlichen – dann erscheint hier die Benutzeransicht.
        </p>
      ) : null}

      {status === "loading" ? <p role="status">Lade veröffentlichtes TAG …</p> : null}
      {error ? (
        <p className="errorbar publish-error" role="alert">
          {error}
        </p>
      ) : null}
      {action.busy ? <p role="status">Aktion läuft …</p> : null}
      {action.message ? (
        <p className="publish-success" role="status">
          {action.message}
        </p>
      ) : null}
      {action.error ? (
        <p className="errorbar publish-error" role="alert">
          {action.error}
        </p>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        className="live-file-input"
        aria-label="Datei für Upload auswählen"
        accept={acceptFor(pending?.acceptedTypes)}
        onChange={(event) => handleFile(event.target.files)}
      />

      {meta ? (
        <p className="live-meta" role="status">
          {meta.source === "v2" ? "v2 (heute gespeichert)" : "v3"} · Revision {meta.revision ?? "–"} ·{" "}
          {formatBytes(meta.bytes)} · {meta.blockCount} Blöcke · {meta.itemCount} Items · {meta.durationMs} ms
          {meta.etag ? ` · ETag ${meta.etag.slice(0, 12)}…` : ""}
        </p>
      ) : null}
      {warnings.map((warning) => (
        <p className="publish-admin-note" key={warning}>
          {warning}
        </p>
      ))}

      {result ? (
        <div className="live-stage">
          <div className="live-device" style={{ width }}>
            <TagContentView
              document={result.document}
              items={result.items}
              widthPx={width}
              principal={result.meta.role}
              onAction={handleAction}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
