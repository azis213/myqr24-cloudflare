import { collectionText, type ClassifiedScan } from "./scanPayload";

/**
 * Aktionsliste des Scan-Ergebnisses (Spezifikation 1.9, §3.9).
 *
 * Bewusst eine Liste statt fester Buttons: weitere Funktionen (Teilen, NFC
 * beschreiben, Karte) lassen sich später ergänzen, ohne die Ansicht umzubauen.
 */
export type ScanActionId = "open-tag" | "claim-tag" | "open-link" | "show-wlan" | "save-collection";

export interface ScanAction {
  id: ScanActionId;
  label: string;
  tone: "primary" | "secondary";
  disabled?: boolean;
  hint?: string;
}

export interface ScanActionContext {
  authenticated: boolean;
  savedInCollection: boolean;
}

export function resultActions(scan: ClassifiedScan, context: ScanActionContext): ScanAction[] {
  const text = collectionText(scan);
  const saveDisabled = text === null || context.savedInCollection;
  const saveHint = text === null
    ? "Zu lang für die Sammlung (max. 255 Zeichen)."
    : context.savedInCollection
      ? "Liegt bereits in deiner Sammlung."
      : context.authenticated
        ? undefined
        : "Zum Speichern wird eine Anmeldung benötigt.";

  const save: ScanAction = {
    id: "save-collection",
    label: context.savedInCollection ? "In Sammlung ✓" : "TAG speichern",
    tone: scan.kind === "text" ? "primary" : "secondary",
    ...(saveDisabled ? { disabled: true } : {}),
    ...(saveHint ? { hint: saveHint } : {}),
  };

  switch (scan.kind) {
    case "tag": {
      // Zweiter Weg neben „öffnen": den TAG direkt in den Account übernehmen.
      // Ohne Anmeldung bleibt die Aktion sichtbar, aber gesperrt.
      const claim: ScanAction = {
        id: "claim-tag",
        label: "TAG übernehmen",
        tone: "secondary",
        ...(context.authenticated ? {} : { disabled: true, hint: "Zum Übernehmen wird eine Anmeldung benötigt." }),
      };
      return [
        { id: "open-tag", label: "TAG öffnen", tone: "primary" },
        claim,
        save,
      ];
    }
    case "link":
      return [
        { id: "open-link", label: "Öffnen", tone: "primary" },
        save,
      ];
    case "wlan":
      return [
        { id: "show-wlan", label: "WLAN-Details", tone: "primary" },
        save,
      ];
    default:
      return [save];
  }
}
