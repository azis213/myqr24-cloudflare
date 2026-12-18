/**
 * QR-Code als eingebettetes SVG (Build-Zeit, keine Laufzeit-Abhängigkeit).
 *
 * Der QR zeigt auf den Beispiel-TAG im Scan-Host. Ist kein Beispiel-TAG
 * konfiguriert, wird kein QR erzeugt (siehe `tagCard`).
 */
import QRCode from "qrcode";

export async function qrSvg(text: string): Promise<string> {
  if (typeof text !== "string" || text === "") {
    return "";
  }

  const svg = await QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#0A2540", light: "#ffffff" },
  });

  /* Das SVG trägt keine `role`/`aria-label`: die Beschriftung liefert die Karte. */
  return svg.replace("<svg ", '<svg class="qr-svg" aria-hidden="true" focusable="false" ');
}
