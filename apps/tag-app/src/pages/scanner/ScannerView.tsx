import { useState, type RefObject } from "react";
import type { DecoderName } from "../../features/scanner/decoder";
import type { CameraError, CameraFacing } from "../../features/scanner/camera";
import type { ClassifiedScan } from "../../features/scanner/scanPayload";
import type { ScannerPrefs } from "../../features/scanner/prefs";
import { resultActions, type ScanAction } from "../../features/scanner/resultActions";
import type { SessionStatus } from "../../session/useSession";
import { ScannerOptions } from "./ScannerOptions";

/**
 * Scanner-Ansicht (Spezifikation 1.9, §3.9).
 *
 * Reine Darstellung: Kamera, Decoder und Cache leben in der Seite bzw. in
 * `src/features/scanner/*`. Jeder Scan ist zu diesem Zeitpunkt bereits im
 * Geräte-Cache; die Karte sagt das auch.
 */
export type ScannerState =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "scanning" }
  | { kind: "result"; scan: ClassifiedScan; savedInCollection: boolean }
  | { kind: "error"; error: CameraError; detail?: string };

export interface ScannerNotice {
  tone: "success" | "error";
  message: string;
}

export interface ScannerViewProps {
  state: ScannerState;
  status: SessionStatus;
  prefs: ScannerPrefs;
  notice?: ScannerNotice;
  facing: CameraFacing;
  decoderName?: DecoderName;
  videoRef: RefObject<HTMLVideoElement | null>;
  onStart: () => void;
  onStop: () => void;
  onSwitchCamera: () => void;
  onPickFile: (file: File) => void;
  onAction: (action: ScanAction) => void;
  onRescan: () => void;
  onTogglePref: (key: keyof ScannerPrefs, value: boolean) => void;
  onLogin: () => void;
  onCopy: (value: string) => void;
}

const KIND_LABEL: Record<ClassifiedScan["kind"], string> = {
  tag: "myQR24 TAG",
  link: "Fremder Link",
  wlan: "WLAN",
  text: "Text",
};

function ResultCard({
  scan,
  savedInCollection,
  status,
  onAction,
  onRescan,
  onCopy,
}: {
  scan: ClassifiedScan;
  savedInCollection: boolean;
  status: SessionStatus;
  onAction: (action: ScanAction) => void;
  onRescan: () => void;
  onCopy: (value: string) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const actions = resultActions(scan, {
    authenticated: status === "authenticated",
    savedInCollection,
  });

  return (
    <section className="scanner-result" aria-labelledby="scanner-result-heading">
      <p className={`scan-badge scan-badge-${scan.kind}`}>{KIND_LABEL[scan.kind]}</p>
      <h2 id="scanner-result-heading">{scan.label}</h2>

      {scan.kind === "link" && (
        <p className="scan-item-url">
          Link: <a href={scan.url} rel="noreferrer">{scan.url}</a>
        </p>
      )}

      {scan.kind === "wlan" && scan.wlan && (
        <dl className="scanner-wlan">
          <div>
            <dt>Netzwerk (SSID)</dt>
            <dd>{scan.wlan.ssid}</dd>
          </div>
          <div>
            <dt>Sicherheit</dt>
            <dd>{scan.wlan.security === "nopass" ? "offen" : scan.wlan.security}</dd>
          </div>
          <div>
            <dt>Versteckt</dt>
            <dd>{scan.wlan.hidden ? "ja" : "nein"}</dd>
          </div>
          <div>
            <dt>Passwort</dt>
            <dd>
              {scan.wlan.hasPassword
                ? showPassword && scan.wlanPassword
                  ? scan.wlanPassword
                  : "••••••••"
                : "kein Passwort im Code"}
            </dd>
          </div>
        </dl>
      )}

      {scan.kind === "wlan" && (
        <div className="scan-item-actions">
          <button className="button button-secondary" onClick={() => onCopy(scan.wlan?.ssid ?? "")} type="button">
            SSID kopieren
          </button>
          {scan.wlanPassword && (
            <>
              <button className="button button-secondary" onClick={() => setShowPassword((value) => !value)} type="button">
                {showPassword ? "Passwort verbergen" : "Passwort anzeigen"}
              </button>
              <button className="button button-secondary" onClick={() => onCopy(scan.wlanPassword ?? "")} type="button">
                Passwort kopieren
              </button>
            </>
          )}
        </div>
      )}

      {scan.kind !== "wlan" && (
        <pre className="scanner-raw">{scan.kind === "tag" ? scan.scanUrl ?? scan.raw : scan.raw}</pre>
      )}

      <p className="scan-item-status">Im Cache dieses Geräts gespeichert.</p>

      <div className="scan-item-actions">
        {actions.map((action) => (
          <button
            className={action.tone === "primary" ? "button button-primary" : "button button-secondary"}
            disabled={action.disabled}
            key={action.id}
            onClick={() => onAction(action)}
            type="button"
          >
            {action.label}
          </button>
        ))}
        <button className="button button-secondary" onClick={onRescan} type="button">
          Erneut scannen
        </button>
      </div>
      {actions.filter((action) => action.hint).map((action) => (
        <p className="scan-item-status" key={`${action.id}-hint`}>{action.hint}</p>
      ))}
    </section>
  );
}

export function ScannerView({
  state,
  status,
  prefs,
  notice,
  facing,
  decoderName,
  videoRef,
  onStart,
  onStop,
  onSwitchCamera,
  onPickFile,
  onAction,
  onRescan,
  onTogglePref,
  onLogin,
  onCopy,
}: ScannerViewProps) {
  return (
    <main className="scanner-page">
      <header className="scanlist-head">
        <p className="eyebrow">Scannen</p>
        <h1>QR-TAG scannen</h1>
        <p className="scanlist-hint">
          Die Kamera startet erst auf deinen Klick. Jeder Scan – myQR24-TAG, fremder Link, Text oder
          WLAN – wird zuerst auf diesem Gerät gespeichert. Erst danach öffnest du ihn.
        </p>
      </header>

      {notice && (
        <p className={notice.tone === "success" ? "scanner-notice is-success" : "scanner-notice is-error"} role="status">
          {notice.message}
        </p>
      )}

      {state.kind === "idle" && (
        <section className="scanner-stage">
          <p className="scanner-placeholder">Kamera ist aus.</p>
          <div className="scan-item-actions">
            <button className="button button-primary button-hero" onClick={onStart} type="button">
              Kamera starten
            </button>
          </div>
          <p className="scan-item-status">
            Kein Kamerazugriff? Nimm ein Foto des Codes auf – es wird nur auf diesem Gerät ausgewertet.
          </p>
          <label className="button button-secondary scanner-file">
            Foto aufnehmen
            <input
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onPickFile(file);
                event.target.value = "";
              }}
              type="file"
            />
          </label>
        </section>
      )}

      {state.kind === "starting" && (
        <section className="scanner-stage">
          <p className="scanner-placeholder">Kamera wird gestartet …</p>
        </section>
      )}

      {state.kind === "scanning" && (
        <section className="scanner-stage">
          <video autoPlay className="scanner-video" muted playsInline ref={videoRef} />
          <p className="scan-item-status">
            Halte den QR-Code in den Rahmen. {decoderName === "native" ? "Nativer Decoder." : decoderName === "jsqr" ? "jsQR-Decoder." : ""}
          </p>
          <div className="scan-item-actions">
            <button className="button button-secondary" onClick={onSwitchCamera} type="button">
              {facing === "environment" ? "Frontkamera" : "Rückkamera"}
            </button>
            <button className="button button-secondary" onClick={onStop} type="button">
              Abbrechen
            </button>
          </div>
        </section>
      )}

      {state.kind === "result" && (
        <ResultCard
          onAction={onAction}
          onCopy={onCopy}
          onRescan={onRescan}
          savedInCollection={state.savedInCollection}
          scan={state.scan}
          status={status}
        />
      )}

      {state.kind === "error" && (
        <section className="scanner-stage">
          <p className="scanner-notice is-error" role="alert">{state.error.message}</p>
          <div className="scan-item-actions">
            <button className="button button-primary" onClick={onStart} type="button">
              Erneut versuchen
            </button>
          </div>
          <label className="button button-secondary scanner-file">
            Foto aufnehmen
            <input
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onPickFile(file);
                event.target.value = "";
              }}
              type="file"
            />
          </label>
        </section>
      )}

      <ScannerOptions onLogin={onLogin} onToggle={onTogglePref} prefs={prefs} status={status} />
    </main>
  );
}
