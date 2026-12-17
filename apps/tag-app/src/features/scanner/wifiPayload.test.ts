import { describe, expect, it } from "vitest";
import { parseWifiPayload, wlanInfo } from "./wifiPayload";

describe("WLAN-QR-Codes", () => {
  it("liest SSID, Sicherheit und verstecktes Netz", () => {
    expect(parseWifiPayload("WIFI:T:WPA;S:Cafe-Gast;P:geheim123;H:true;;")).toEqual({
      ssid: "Cafe-Gast",
      security: "WPA",
      hidden: true,
      password: "geheim123",
    });
  });

  it("beachtet Escapes und Feldreihenfolge", () => {
    expect(parseWifiPayload("wifi:S:Netz\\;mit\\:Sonderzeichen;T:WEP;;")?.ssid).toBe("Netz;mit:Sonderzeichen");
    expect(parseWifiPayload("WIFI:H:false;S:Offen;T:nopass;;")).toMatchObject({
      ssid: "Offen",
      security: "nopass",
      hidden: false,
    });
  });

  it("weist Codes ohne SSID und fremde Inhalte ab", () => {
    expect(parseWifiPayload("WIFI:T:WPA;P:ohne-ssid;;")).toBeNull();
    expect(parseWifiPayload("https://example.com")).toBeNull();
    expect(parseWifiPayload("WIFI:")).toBeNull();
  });

  it("gibt für den Cache nur die Info über das Passwort zurück", () => {
    const info = wlanInfo({ ssid: "Netz", security: "WPA", hidden: false, password: "geheim" });
    expect(info).toEqual({ ssid: "Netz", security: "WPA", hidden: false, hasPassword: true });
    expect("password" in info).toBe(false);
  });
});
