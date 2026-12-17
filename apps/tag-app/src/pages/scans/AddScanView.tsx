import { isLinkUrl } from "../../features/scans/scanRows";

/**
 * Formular „Scan hinzufügen" (Spezifikation 1.8, §3.8).
 *
 * Bewusst **ohne** URL-Prüfung: Jede Eingabe bis `maxLength` Zeichen wird
 * gespeichert – als Link geöffnet wird sie nur, wenn sie `http(s)` ist.
 */
export interface AddScanViewProps {
  value: string;
  maxLength: number;
  submitting: boolean;
  tooLong: boolean;
  limitReached: boolean;
  error?: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function AddScanView({
  value,
  maxLength,
  submitting,
  tooLong,
  limitReached,
  error,
  onChange,
  onSubmit,
  onCancel,
}: AddScanViewProps) {
  const trimmed = value.trim();
  const disabled = submitting || trimmed.length === 0 || tooLong || limitReached;

  return (
    <main className="scanlist-page">
      <header className="scanlist-head">
        <p className="eyebrow">In deinem Konto</p>
        <p className="scanlist-hint">
          Füge eine URL oder einen Scan-Text ein – zum Beispiel eine TAG-URL, einen fremden
          QR-Code-Link oder eine Adresse, die du dir merken willst. Gespeichert werden nur der Text
          und der Zeitpunkt, keine Inhalte.
        </p>
      </header>

      <form
        className="add-scan-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="add-scan-input">URL oder Scan-Text</label>
        <textarea
          id="add-scan-input"
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://… oder abc123"
          rows={3}
          value={value}
        />
        <p className="scanlist-hint">
          {trimmed.length === 0
            ? `Maximal ${maxLength} Zeichen.`
            : isLinkUrl(trimmed)
              ? "Wird als Link geöffnet."
              : "Wird als Text gespeichert."}
        </p>
        {tooLong && <p className="form-error">Der Text ist zu lang (maximal {maxLength} Zeichen).</p>}
        {limitReached && (
          <p className="form-error">
            Die Sammlung ist voll. Entferne zuerst einen Eintrag, um Platz zu schaffen.
          </p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="scan-item-actions">
          <button className="button button-primary" disabled={disabled} type="submit">
            {submitting ? "Speichern …" : "Hinzufügen"}
          </button>
          <button className="button button-secondary" onClick={onCancel} type="button">
            Abbrechen
          </button>
        </div>
      </form>
    </main>
  );
}
