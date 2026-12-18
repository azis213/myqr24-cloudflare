import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regressionstest fuer APP-TC-PWA-008: Die App-Shell des Service Workers darf
 * keine grossen Quelldateien enthalten, und die Installation darf nicht an einer
 * einzelnen Ressource scheitern. Beides ist Voraussetzung dafuer, dass Chrome die
 * App als installierbar bewertet.
 */
const serviceWorkerPath = fileURLToPath(new URL("../public/service-worker.js", import.meta.url));
const source = readFileSync(serviceWorkerPath, "utf8");

function appShellBlock(): string {
    const match = source.match(/const APP_SHELL = \[([\s\S]*?)\];/);
    return match?.[1] ?? "";
}

describe("service-worker.js App-Shell", () => {
    it("enthaelt die Installationsicons und das Manifest", () => {
        const shell = appShellBlock();

        expect(shell).toContain('"/manifest.webmanifest"');
        expect(shell).toContain('"/qr-icon-192.png"');
        expect(shell).toContain('"/qr-icon-512.png"');
    });

    it("enthaelt nicht die grosse Quelldatei qr-icon-1024.png", () => {
        // Die grosse Quelldatei im Precache gefaehrdet die Installation auf mobiler Verbindung;
        // fuer Favicon und Installation genuegen 192 und 512.
        expect(appShellBlock()).not.toContain('"/qr-icon-1024.png"');
    });

    it("bedient das Manifest nicht cache-first", () => {
        // Das Manifest entscheidet ueber die Installierbarkeit und muss nach
        // einem Deploy sofort die neue Fassung liefern.
        const staticAssets = source.match(/const STATIC_ASSETS = new Set\(\[([\s\S]*?)\]\);/);

        expect(staticAssets?.[1]).toContain('"/qr-icon-192.png"');
        expect(staticAssets?.[1]).not.toContain("/manifest.webmanifest");
    });

    it("cacht jede Shell-Ressource einzeln statt alles-oder-nichts", () => {
        expect(source).toMatch(/CACHE_NAME = "myqr24-tag-app-shell-v\d+"/);
        expect(source).toContain("cache.add(path)");
        expect(source).not.toContain("cache.addAll(");
    });
});
