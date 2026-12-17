/**
 * Testfaelle der Staging-Umgebung.
 *
 * Die IDs stammen aus der Staging-D1 (`tag_routing`) und dem veroeffentlichten
 * Range-Index. Sie sind bewusst hier hinterlegt, damit die Testseite den
 * Redirect-Pfad ohne Zuruf testen kann. Die Liste enthaelt keine Geheimnisse.
 *
 * Wichtig: Die Karten werden ueber die Scan-Domain geoeffnet (siehe
 * `config/scanOrigin.ts`). Ein interner Link auf `/tag/<id>` waere ein
 * Fehlerpfad, weil die Signatur nur der Edge Router ausstellt.
 */
import { scanTagUrl } from "../config/scanOrigin";

export interface TestTagEntry {
  tagId: string;
  label: string;
  protection: "public" | "pin_required";
  /** Erwartetes Verhalten der Kette Scan -> Edge -> App. */
  expectation: string;
}

export const stagingTestTags: TestTagEntry[] = [
  {
    tagId: "g3brcxowbb",
    label: "Standard-Testtag (10-stellig)",
    protection: "public",
    expectation: "/t/g3brcxowbb leitet mit Signatur auf die App; Inhalt erscheint ohne PIN.",
  },
  {
    tagId: "nk6tfgiery",
    label: "Testtag mit Revision 2 (PIN)",
    protection: "pin_required",
    expectation: "/t/nk6tfgiery verlangt den PIN (Test-PIN siehe test/20-test-staging/README.md); danach erscheint der Inhalt mit Revision 2.",
  },
  {
    tagId: "56cvus01p4",
    label: "Testtag mit Revision 2 (zweite ID)",
    protection: "public",
    expectation: "Wie oben; dient dem Vergleich zweier TAGs mit gleicher Struktur.",
  },
  {
    tagId: "rsq45q",
    label: "6-stellige Range-ID ohne D1-Zeile",
    protection: "public",
    expectation: "/t/rsq45q leitet weiter, die App zeigt jedoch keine Inhalte (nichts veroeffentlicht).",
  },
];

/**
 * Direktaufruf ohne Scan-Signatur. Zeigt den Fehlerpfad der App: die App
 * verlangt die Signatur aus dem Edge-Redirect (`mode`, `av`, `rv`, `nonce`,
 * `exp`, `sig`), ein Cookie oder eine gueltige Sitzung.
 *
 * Die Beispiel-URL wird berechnet und nicht mehr fest eingetragen: auf der
 * Staging-Fassade zeigt sie auf `s.myqr24.com`, lokal auf den Edge-Container
 * und in einer Vorschau auf dieselbe Scan-Domain wie die Fassade.
 */
export function scanRequiredHint(exampleTagId = "g3brcxowbb"): string {
  return (
    "Direktaufrufe von /tag/<id> ohne die Signatur aus dem Edge-Redirect werden bewusst abgewiesen. " +
    `Oeffne den Testfall ueber die Scan-URL, zum Beispiel ${scanTagUrl(exampleTagId)}.`
  );
}