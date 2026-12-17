import { describe, expect, it } from "vitest";
import { classifyScan, collectionText } from "./scanPayload";

const staging = { hostname: "app-staging.myqr24.com", protocol: "https:" };
const production = { hostname: "app.myqr24.com", protocol: "https:" };

describe("QR-Inhalt klassifizieren", () => {
  it("erkennt Plattform-TAGs und baut einen kanonischen Scan-Link", () => {
    expect(classifyScan("https://s.myqr24.com/t/ab12cd?src=qr", staging)).toMatchObject({
      kind: "tag",
      tagId: "ab12cd",
      scanUrl: "https://s.myqr24.com/t/ab12cd",
      label: "TAG ab12cd",
    });
    expect(classifyScan("https://p.myqr24.com/t/g3brcxowbb", production)?.tagId).toBe("g3brcxowbb");
    expect(classifyScan("http://127.0.0.1:8786/t/ab12cd", staging)?.kind).toBe("tag");
  });

  it("behandelt fremde Links als Link, alles andere als Text", () => {
    expect(classifyScan("https://www.example.com/weg?x=1", staging)).toMatchObject({
      kind: "link",
      host: "example.com",
      label: "example.com",
    });
    expect(classifyScan("mailto:test@example.com", staging)).toMatchObject({ kind: "text" });
    expect(classifyScan("javascript:alert(1)", staging)).toMatchObject({ kind: "text" });
  });

  it("erkennt WLAN-Codes vor allem anderen", () => {
    const scan = classifyScan("WIFI:T:WPA;S:Cafe-Gast;P:geheim;;", staging);
    expect(scan).toMatchObject({ kind: "wlan", label: "Cafe-Gast", wlan: { ssid: "Cafe-Gast", hasPassword: true } });
    expect(scan?.wlanPassword).toBe("geheim");
  });

  it("weist leere und überlange Inhalte ab", () => {
    expect(classifyScan("   ", staging)).toBeNull();
    expect(classifyScan(42, staging)).toBeNull();
    expect(classifyScan("x".repeat(2049), staging)).toBeNull();
  });

  it("liefert den Sammlungstext ohne WLAN-Passwort", () => {
    const tag = classifyScan("https://s.myqr24.com/t/ab12cd", staging)!;
    expect(collectionText(tag)).toBe("https://s.myqr24.com/t/ab12cd");

    const wlan = classifyScan("WIFI:T:WPA;S:Cafe-Gast;P:geheim;;", staging)!;
    expect(collectionText(wlan)).toBe("WLAN: Cafe-Gast");

    const text = classifyScan("kurzer Text", staging)!;
    expect(collectionText(text)).toBe("kurzer Text");

    const long = classifyScan(`https://example.com/${"a".repeat(250)}`, staging)!;
    expect(collectionText(long)).toBeNull();
  });
});
