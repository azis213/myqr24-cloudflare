# Änderungen am App-Design

## 2026-12-18 – Anlage und Angleichung der TAG-App

- Ordner `docs/50-Design/app-design` angelegt: `tokens.md` als verbindliche
  Referenz, `home-app.md` (Kopie aus der Plattform-Spezifikation §8),
  `tag-app.md` (Ist-Stand, Mapping, Vorrangregeln), `palettes/` (Vorbereitung
  benutzerdefinierter TAG-Paletten).
- TAG-App von Grün/Gold auf die Markenpalette umgestellt:
  - Tokens in `apps/tag-app/src/styles.css` (identisch mit `site.css` der
    home-app), alle sieben Stylesheets ohne Rohfarben.
  - Gold entfernt: Cyan nur als Hairline, Hinweisflächen in `--mq-blue-050`,
    Buttons primär Cyber Blue, sekundär mit `--mq-border`.
  - Wortmarke mit Icon und Blau→Violett-Verlauf in öffentlicher Kopfzeile und
    Verwaltung; Fallback und `forced-colors` wie in der home-app.
  - Neue semantische Tokens `--mq-ok/warn/info/danger` samt `-050`-Flächen.
- Neue Datei `apps/tag-app/src/rendering/palette.ts` (`BRAND_PALETTE` hell/dunkel);
  `theme.ts` bezieht die Standardwerte daraus.
- Neuer Test `apps/tag-app/test/design-tokens.test.ts` sichert Tokens,
  Font-Stack und das Fehlen von Altfarben ab.

### Nachtrag: Buttons auf der TAG-Startseite

- „NFC-TAG scannen" und „Testfälle öffnen" übernehmen die Blau-Füllung von
  „QR-TAG scannen" (`--mq-blue-500`, Hover `--mq-blue-600`), weil transparente
  Buttons auf dem Navy-Panel nicht lesbar waren.
- Deaktivierte Buttons sind auf 55 % gedimmt (`cursor: not-allowed`); der
  „bald"-Chip nutzt `--mq-blue-050` mit Navy-Text.

Geplant: eigene TAG-Paletten (siehe `palettes/README.md`), danach Rückfluss in
beide Apps als bewusster Schritt.
