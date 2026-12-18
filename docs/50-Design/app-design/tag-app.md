# Design der TAG-App

**Stand:** 2026-12-18. Die TAG-App nutzt seit diesem Datum dieselben Farben,
Schriften und Formregeln wie die home-app (`tokens.md`). Bis dahin war sie grün/gold.

## Wo die Tokens liegen

| Ort | Inhalt |
| --- | --- |
| `apps/tag-app/src/styles.css` | `:root` mit allen `--mq-*`-, `--radius-*`-, `--space-*`- und Font-Tokens; Basis für `body` |
| `apps/tag-app/src/styles/{shell,tags,tariff,detail,payments,wizard}.css` | Komponenten-Styles, ausschließlich über Tokens |
| `apps/tag-app/src/rendering/palette.ts` | `BRAND_PALETTE` (hell/dunkel) als TS-Spiegel für die TAG-Darstellung |
| `apps/tag-app/src/rendering/theme.ts` | setzt `--tag-*`-Variablen aus TAG-Theme + Markenpalette |

Die Werte sind bewusst doppelt vorhanden (CSS und TS): CSS kann keine
TS-Konstanten lesen. `test/design-tokens.test.ts` gleicht beide Seiten ab.

## Marke im Kopf

- Öffentliche Kopfzeile (`src/App.tsx`) und Verwaltung (`src/app/AppShell.tsx`)
  zeigen dasselbe Icon wie die home-app (`/qr-icon-192.png`, 32 px bzw. 24 px)
  und die Wortmarke `my` + `QR24` im Verlauf Cyber Blue → Digital Purple.
- Fallback ohne `background-clip: text`: einfarbig Cyber Blue; im
  Windows-Kontrastmodus ohne Verlauf.
- Die frühere Goldkachel mit „QR" entfällt.

## Mapping Alt → Neu

| Alt (grün/gold) | Neu |
| --- | --- |
| `#12372a`, `#14372b` | `--mq-navy-900` (Flächen, aktive Navigation, Überschriften) |
| `#24543e`, `#1e5b42`, `#1e3a8a` | `--mq-blue-600` (Akzentrahmen, Fortschritt, Links) |
| `#f5c85b` (Gold) | entfällt: `--mq-cyan-400` (Hairline), `--mq-blue-050` (Flächen) |
| `#eef1eb`, `#f4f8f5`, `#f7faf7` | `--mq-paper` |
| `#eef3ee`, `#f2f6f2`, `#dfeae1` | `--mq-blue-050` |
| `#fff`, `#fdfefc`, `#fcfdfb` | `--mq-surface`; Text darauf `--mq-on-accent` |
| `#18221d`, `#1c2820` | `--mq-text` |
| `#66766a`, `#59675f`, `#3d4a42`, `#34463b` | `--mq-text-2` |
| `#dbe1da`, `#c9d3cb`, `#cfdad2`, `#e3e9e3` | `--mq-border` |
| `#d9ecd9`, `#dcefe2`, `#2f7d54` | `--mq-ok-050`, `--mq-ok` |
| `#fdf3e2`, `#fdf6ea`, `#6b4a12`, `#b07a12` | `--mq-warn-050`, `--mq-warn` |
| `#fde9e6`, `#f7e0dd`, `#9b2c1e`, `#8a1c1c` | `--mq-danger-050`, `--mq-danger` |

Weitere Angleichungen:

- Font-Stacks und Gewichte wie die home-app (700 statt 750/800, Monospace nur
  für Kennungen/URLs).
- Buttons: primär Cyber Blue (Hover `--mq-blue-600`), sekundär transparent mit
  `--mq-border`; die goldene Schaltfläche entfällt. Auf dunklen Markenflächen
  (Startseiten-Panel) tragen auch sekundäre Buttons die Blau-Füllung des
  Primärbuttons; deaktivierte Buttons sind auf 55 % gedimmt.
- Radien über `--radius-card`/`--radius-input`; Karten und Panels ohne Schatten.
- Öffentliche Startseite: Navy-Panel mit Blueprint-Raster (24 px) und Cyan-Hairline.
- Headline-Größen wie die home-app (`clamp(2rem, 5vw, 3.2rem)`).

## Komponenten

| Bereich | Datei | Besonderheit |
| --- | --- | --- |
| Kopfzeile öffentlich | `styles.css` (`.app-header`, `.brand`) | Icon + Gradient-Wortmarke |
| Verwaltungsrahmen | `styles/shell.css` | Topbar, Sidebar, Drawer, aktive Seite in Navy |
| Meine Tags | `styles/tags.css` | Zeilen, Chips, Filter, Speicherbalken |
| TAG-Detail | `styles/detail.css` | Panels, Struktur-Gerüste, Banner (info/warn/danger) |
| Tarife | `styles/tariff.css` | Empfehlung/ausgewählt über 2-px-Rahmen statt Innenring |
| Assistent | `styles/wizard.css` | Schritte, Auswahlkarten, Fehlerzustände |
| Belege | `styles/payments.css` | Simulation-Hinweis in Warnfarbe |
| Scanner/Scanlist | `styles.css` | Scan-Linie in Cyan, Kamera-Hintergrund Navy |
| TAG-Darstellung | `styles.css` (`.tag-panel`, `.tag-page`) | `--tag-*`-Variablen aus Nutzdaten |
| TAG-Rahmen | `pages/tags/detail/TagLayout.tsx`, `TagHeader.tsx`, `TagTabs.tsx` | Kopf, Status-Hinweis und Tab-Leiste bleiben auf allen Bereichen sichtbar; Tabs als Links mit `aria-current`, Leiste sticky |
| Öffentliche Kopfzeile | `app/PublicHeader.tsx` | Brand, `Scanlist`, `Meine Tags` (außer `/tag/{id}`), Konto (Anmelden bzw. E-Mail + Abmelden); bricht mobil um |
| TAG-Bereichs-Vorschauen | `pages/tags/detail/preview/TagSectionPreviewPage.tsx` | Platzhalter für `settings`, `content`, `ownership`, `dashboard`; zeigt TAG-ID und Rückweg, lädt nichts |

## Abweichungen zur home-app (bewusst)

- Grundschrift 16 px (home-app 17 px), weil die Verwaltung dichter ist.
- Inhaltsbreiten: öffentlich `68rem`, Verwaltung `84rem` (home-app 1120 px).
- Semantische Farben (`--mq-ok`, `--mq-warn`, `--mq-info`, `--mq-danger`) sind
  auch hier bedeutungsgebunden und nicht markenblau.
- TAG-Themes aus Nutzdaten behalten Vorrang; Details unten.

## Vorrangregeln der Farben

1. **App-Chrome:** `--mq-*` aus `styles.css`.
2. **Standard-TAG-Palette:** `BRAND_PALETTE` aus `rendering/palette.ts`.
3. **TAG-Theme:** `RenderTheme.colors` (Nutzdaten) überschreibt 2.
4. **Element-Overrides:** `elementSurfaceStyle`/`headingStyle` überschreiben 2–3
   für einzelne Blöcke.

Damit bleiben TAGs individuell gestaltbar, während die App einheitlich aussieht.
