import type { SessionStatus } from "../../session/useSession";
import { canAutoAdd, supportsGeolocation, type ScannerPrefs } from "../../features/scanner/prefs";

/**
 * Optionen des Scanners (Spezifikation 1.9, §3.9).
 *
 * Zwei Opt-ins, beide standardmäßig aus. Die Auto-Übernahme ist ohne Anmeldung
 * grau; die Position nur, wenn das Gerät sie kennt.
 */
export interface ScannerOptionsProps {
  status: SessionStatus;
  prefs: ScannerPrefs;
  onToggle: (key: keyof ScannerPrefs, value: boolean) => void;
  onLogin: () => void;
}

export function ScannerOptions({ status, prefs, onToggle, onLogin }: ScannerOptionsProps) {
  const autoAddAvailable = canAutoAdd(status);
  const locationAvailable = supportsGeolocation();

  return (
    <section className="scanner-options" aria-labelledby="scanner-options-heading">
      <h2 id="scanner-options-heading">Optionen</h2>

      <label className={autoAddAvailable ? "scanner-option" : "scanner-option is-disabled"}>
        <input
          checked={prefs.autoAddToAccount}
          disabled={!autoAddAvailable}
          onChange={(event) => onToggle("autoAddToAccount", event.target.checked)}
          role="switch"
          type="checkbox"
        />
        <span>
          <strong>Scans automatisch in meine Sammlung übernehmen</strong>
          <small>
            {autoAddAvailable
              ? "Gilt für myQR24-TAGs und fremde Links. WLAN und Text speicherst du bewusst selbst."
              : "Nur mit Anmeldung – der Schalter ist deshalb grau."}
          </small>
        </span>
      </label>

      {!autoAddAvailable && (
        <p className="scanner-option-hint">
          <button className="button button-secondary" onClick={onLogin} type="button">Anmelden</button>{" "}
          dann steht der Schalter zur Verfügung.
        </p>
      )}

      <label className={locationAvailable ? "scanner-option" : "scanner-option is-disabled"}>
        <input
          checked={prefs.rememberLocation}
          disabled={!locationAvailable}
          onChange={(event) => onToggle("rememberLocation", event.target.checked)}
          role="switch"
          type="checkbox"
        />
        <span>
          <strong>Position beim Scannen merken</strong>
          <small>
            {locationAvailable
              ? "Die Position bleibt auf diesem Gerät und wird nie an den Server übertragen."
              : "Dieses Gerät unterstützt keine Position."}
          </small>
        </span>
      </label>
    </section>
  );
}
