import QRCode from "qrcode";
import type { QrMatrix } from "./matrix";

/**
 * QR-Matrix für die Scan-URL eines TAGs – vollständig im Client erzeugt.
 *
 * Dieses Modul ist der **einzige** Ort mit der `qrcode`-Abhängigkeit. Das Panel
 * lädt es erst beim Klick auf „QR-Code anzeigen" (eigener Chunk), damit der
 * Startbundle klein bleibt. Fehlerkorrektur „M" wie in `apps/home-app/src/qr.ts`:
 * robust genug für Karton und Verpackung, ohne den Code unnötig zu vergrößern.
 */

export const QR_ERROR_CORRECTION = "M" as const;

export function createQrMatrix(
  text: string,
  errorCorrectionLevel: "M" | "Q" = QR_ERROR_CORRECTION,
): QrMatrix {
  if (typeof text !== "string" || text.trim() === "") {
    throw new Error("Leerer Inhalt: ohne Scan-URL gibt es keinen QR-Code.");
  }

  const qr = QRCode.create(text, { errorCorrectionLevel });
  return { size: qr.modules.size, data: qr.modules.data };
}