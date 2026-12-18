# myQR24 App-Design

Zentrale Design-Dokumentation für die myQR24-Anwendungen. Sie beschreibt Farben,
Typografie und Formensprache so, dass die Apps später aus einer gemeinsamen Quelle
weiterentwickelt werden können.

**Stand:** 2026-12-18. Diese Dokumente werden **nur auf ausdrücklichen Wunsch**
aktualisiert – nicht bei jeder Code-Änderung.

## Arbeitsmodell

1. **Hier entsteht das Zielbild.** `tokens.md` ist die verbindliche Referenz für
   Farben, Schriften, Radien und Abstände. `palettes/` bereitet die späteren
   TAG-Paletten vor.
2. **Die Apps führen eigene Kopien.** Jede App hat ihre Tokens lokal
   (home-app: `src/styles/site.css`, tag-app: `src/styles.css`). Es gibt bewusst
   **keine** Imports, Symlinks oder Build-Abhängigkeiten von diesem Ordner – die
   Apps bleiben vorerst eigenständig lauffähig.
3. **Rückfluss ist ein eigener Schritt.** Wenn sich das Design hier ändert, wird
   es bewusst in die Apps übertragen (CSS-Tokens, `rendering/palette.ts`) und dort
   durch Tests abgesichert.
4. **Icon-Erzeugung bleibt getrennt.** Sie liegt in `docs/50-Design/app-icons`
   (Master, Generator, Verteilung) und ist nicht Teil dieses Ordners.

## Inhalt

| Datei | Zweck |
| --- | --- |
| `tokens.md` | Verbindliche Palette, Typografie, Raster, Radien, Kontrastregeln |
| `home-app.md` | Designbeschreibung der Startseite (Kopie aus der Plattform-Spezifikation §8) |
| `tag-app.md` | Design der TAG-App: Ist-Stand, Übernahme, Abweichungen, Theming-Vorrang |
| `palettes/README.md` | Vorbereitung benutzerdefinierter TAG-Paletten |
| `CHANGELOG.md` | Änderungen an dieser Dokumentation |

## Regeln (gelten für alle Apps)

- Farben ausschließlich über Tokens (`--mq-*`), nie als Rohwert im Stylesheet.
- Cyan (`#00F2FE`) ist **dekorativ** (Hairline, Glow) und trägt nie Text auf Weiß.
- Kanten statt Schatten; Ausnahme sind Fokusringe und die Scan-Linie.
- Markenverläufe nur für Wortmarke, Icon, Scan-Linie und Empfehlungsrahmen.
- Status nie ausschließlich über Farbe; immer zusätzlich Text.
- Touch-Ziele ≥ 44 px, Fokus immer sichtbar, `prefers-reduced-motion` respektieren.
