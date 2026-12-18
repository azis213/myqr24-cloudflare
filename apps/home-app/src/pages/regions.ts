/**
 * Seite „Regionen".
 */
import { SECTION_COPY } from "../content.ts";
import { regionTable, section } from "../layout.ts";

import type { Page } from "../types.ts";

export const regionsPage: Page = {
  path: "/de/regionen",
  title: "Regionen – myQR24",
  description:
    "Zwei Regionen, getrennte Datenbanken: Europa und Welt. Die Region wird beim Konto festgelegt und bestimmt, wo Konto, TAG und Inhalte liegen.",
  render() {
    return `${section({
      level: 1,
      eyebrow: "Regionen",
      title: "Daten in deiner Region",
      lead: SECTION_COPY.regions,
      content: regionTable(),
    })}
${section({
      eyebrow: "Was zentral bleibt",
      title: "Konfiguration ist nicht Zustand",
      content: `<ul class="check-list">
        <li>Preisstufen, Funktionsgrenzen und Ausgabeblöcke liegen als Konfiguration zentral.</li>
        <li>Konto, TAG, Inhalte, Freigaben, Erweiterungen und Laufzeiten liegen in der Region des Kontos.</li>
        <li>Es gibt keinen automatischen Wechsel zwischen Regionen.</li>
        <li>Ein Konto gilt genau für eine Region; für eine andere Region ist ein eigenes Konto nötig.</li>
      </ul>`,
    })}
${section({
      eyebrow: "Scan",
      title: "Der Scan ist regionsunabhängig",
      lead: "Wer einen TAG scannt, landet immer auf der Seite des TAGs – unabhängig davon, wo die scannende Person ist.",
      content: `<ul class="check-list">
        <li>Die Scan-Adresse bleibt dauerhaft gleich.</li>
        <li>Die TAG-ID enthält keine persönlichen Daten.</li>
        <li>Ein TAG lässt sich nicht in eine andere Region verschieben.</li>
      </ul>`,
    })}`;
  },
};
