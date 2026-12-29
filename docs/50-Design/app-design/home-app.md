# Design der home-app

**Kopie** der Designbeschreibung aus
`apps/home-app/docs/Plattform-Spezifikation.md` §8.1–8.6 (Stand 2026-12-18).
Die Spezifikation bleibt für die App maßgeblich; diese Datei dokumentiert das
Design zentral und dient der Weiterentwicklung.

Umsetzung: `apps/home-app/src/styles/site.css`, Markup in
`apps/home-app/src/layout.ts` und `src/pages/*.ts`.

## Logo und Icons

| Datei | Größe | Verwendung |
| --- | --- | --- |
| `qr-icon-192.png` | 192 × 192 | Favicon, Kopfzeile 32 px, Manifest `any` |
| `qr-icon-512.png` | 512 × 512 | Manifest `any`, Social-Vorschau-Basis |
| `apple-touch-icon-180.png` | 180 × 180 | iOS-Homescreen (ohne Alpha) |
| `maskable-512.png` | 512 × 512 | Manifest `maskable`, randlos (ohne Alpha) |
| `qr-icon-1024.png` | 1024 × 1024 | **nicht** im Seitenaufruf; Download/Pressemappe |

- Kein Vektor-Icon: Kopfzeile, Favicon und App-Icon zeigen dasselbe Motiv.
- Ablage: `apps/home-app/public/brand/`, im Build unverändert nach `dist/brand/`.
- Erzeugung zentral in `docs/50-Design/app-icons` (`make-icons.mjs` → `gen-icons/`,
  Verteilung mit `npm run icons:sync`, Prüfung mit `npm run icons:check`).
- Marke = Icon + Wortmarke: „my" in Deep Navy, „QR24" als Verlauf Cyber Blue →
  Digital Purple, Unterzeile „QR Scanner & Generator" nur im Footer.
  Icon 32 px, Wortmarke 1,15 rem/700, `letter-spacing -0.03em`, Abstand 10 px.
- Fallback: ohne `background-clip: text` (alte Browser, Windows-Kontrastmodus)
  erscheint „QR24" einfarbig in Cyber Blue; der Text ist nie unsichtbar.
- `og:image` (1200 × 630) wird aus `qr-icon-1024.png` + Wortmarke erzeugt.

## Farbtokens

Vollständige Tabelle: `tokens.md`. Kern:

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-navy-900` | `#0A2540` | Überschriften, dunkle Sektion |
| `--mq-blue-500` | `#0066FF` | Links, Eyebrows, Fokus, aktive Linien |
| `--mq-blue-600` | `#0052CC` | Hover für Links und Primärbutton |
| `--mq-blue-050` | `#EAF2FF` | Chips, Tabellenkopf, Hinweise |
| `--mq-cyan-400` | `#00F2FE` | nur dekorativ (Scan-Linie, Glow) |
| `--mq-purple-500` | `#7B2CBF` | Gradient-Ende, Empfehlungsrahmen |
| `--mq-paper` | `#F4F7FC` | Seitenhintergrund |
| `--mq-surface` | `#FFFFFF` | Karten, Formulare |
| `--mq-text` | `#0F1B2D` | Fließtext |
| `--mq-text-2` | `#5A6B84` | Sekundärtext |
| `--mq-border` | `#DCE4F0` | 1-px-Linien |
| `--mq-ok` / `--mq-danger` | `#0E7A5F` / `#B3261E` | Semantik |

Regel: Farben nur als Token, nie im Template.

## Typografie

| Rolle | Schrift | Größe | Hinweis |
| --- | --- | --- | --- |
| Überschriften | `Inter` 650–750 | 40–56 px / 28–34 px | keine Serifenschrift |
| Fließtext | `Inter` | 16–18 px, `line-height 1.6` | max. 72 Zeichen |
| Technische Kennungen | `JetBrains Mono` | 13–15 px | `letter-spacing .02em` |
| Labels/Eyebrow | `Inter` 600 | 11 px | uppercase, `.18em`, `--mq-blue-500`; Kapitelnummer `01 \| …` |

## Formensprache

- Radien: Karten 14 px, Buttons/Eingaben 10 px, Chips als Pille (999 px),
  App-Icon 24 % (46 px bei 192 px). Keine Pillen-Buttons.
- Kanten statt Schatten: 1-px-Rahmen; `box-shadow` nur als Fokusring und als
  Scan-Linien-Glow am QR.
- Raster sichtbar: 12 Spalten, `max-width: 1120px`; Sektionen durch 1-px-Linien
  getrennt; Hero und Abschluss tragen das Blueprint-Raster (24-px-Hairlines).
- Verläufe nur als Marke: Wortmarke „QR24", App-Icon, Scan-Linie, Rahmen der
  empfohlenen Preisstufe. Keine Verlaufs-Buttons oder -Flächen.
- Monospace für Daten (`tagId`, Zeitstempel, Regions-Codes).
- Statuschips farbcodiert, aber immer mit Text.
- Kein Dekor außer dem Blueprint-Raster.

## Komponenten

| Komponente | Regeln |
| --- | --- |
| `.btn-primary` | Cyber Blue, weiße Schrift, 10 px Radius, 48 px hoch, Hover `--mq-blue-600` |
| `.btn-secondary` | transparent, 1 px `--mq-border`, Text Navy, Hover-Rahmen Blue |
| `.btn-link` | Navy, 2-px-Unterstrich in Blue, Hover Purple |
| `.card` | weiß, 1 px Rahmen, 14 px Radius, 24 px Innenabstand |
| `.spec-table` | 1-px-Linien, Kopf in `--mq-text-2`, Monospace-Werte |
| `.chip` | Monospace-Wert in `--mq-blue-050` als Pille |
| `.status-dot` | 8 px Punkt + Text |
| `.flow` | horizontale Schrittkette, mobil untereinander |
| `.tag-card` | QR-Mockup mit `tagId`, Status, Region |
| `.sticky-cta` | fixierte Leiste unten, 14 px Radius oben |
| `.faq` / `.mobile-nav` | `<details>/<summary>` |

## Barrierefreiheit

- WCAG 2.2 AA, Kontrast ≥ 4.5:1, Touch-Ziele ≥ 44 px, Fokus sichtbar.
- Cyan nur Dekoration; Verläufe mit einfarbigem Fallback (`@supports`,
  `forced-colors`).
- Status nie nur über Farbe; Restzeiten zusätzlich als Text.
- Layout funktioniert ohne JavaScript; JS nur für Komfort.
- `prefers-reduced-motion` deaktiviert Bewegung.
