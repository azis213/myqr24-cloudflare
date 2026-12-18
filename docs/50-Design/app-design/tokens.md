# Design-Tokens

Verbindliche Werte für alle myQR24-Apps. Die Apps führen Kopien dieser Tokens in
ihren Stylesheets (home-app: `src/styles/site.css`, tag-app: `src/styles.css`).

## Markenfarben

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-navy-900` | `#0A2540` | Deep Navy: Überschriften, dunkle Flächen, Primärtext auf hell |
| `--mq-blue-500` | `#0066FF` | Cyber Blue: Links, Eyebrows, Fokusring, Primärbutton |
| `--mq-blue-600` | `#0052CC` | Hover, aktive Rahmen, Akzentrahmen |
| `--mq-blue-050` | `#EAF2FF` | Chips, Tabellenkopf, Hinweisflächen |
| `--mq-cyan-400` | `#00F2FE` | Scan Cyan: **nur dekorativ** (Hairline, Glow) |
| `--mq-purple-500` | `#7B2CBF` | Digital Purple: Gradient-Ende, Empfehlungsrahmen |
| `--mq-gradient` | `linear-gradient(90deg, blue-500, purple-500)` | Wortmarke, Empfehlungsrahmen |

## Flächen und Text

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-paper` | `#F4F7FC` | Seitenhintergrund |
| `--mq-surface` | `#FFFFFF` | Karten, Formulare, Kopfzeilen |
| `--mq-on-accent` | `#FFFFFF` | Text auf Navy/Blau/Violett |
| `--mq-text` | `#0F1B2D` | Fließtext |
| `--mq-text-2` | `#5A6B84` | Sekundärtext, Labels, Metadaten |
| `--mq-border` | `#DCE4F0` | 1-px-Linien, Tabellen, Raster |
| `--mq-focus` | `#0066FF` | Fokusring (3 px, Offset 2 px) |

## Semantik

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-ok` | `#0E7A5F` | aktiv, freigegeben, gespeichert |
| `--mq-ok-050` | `#E3F4EE` | Fläche dazu |
| `--mq-warn` | `#8A5B00` | Hinweise, ausstehende Schritte |
| `--mq-warn-050` | `#FFF6DD` | Fläche dazu |
| `--mq-info` | `#1A4C8B` | neutrale Information |
| `--mq-info-050` | `#E8F1FC` | Fläche dazu |
| `--mq-danger` | `#B3261E` | Fehler, Sperren, Löschen |
| `--mq-danger-050` | `#FBEAE8` | Fläche dazu |

Semantische Farben bleiben bedeutungsgebunden (grün = OK, rot = Fehler), auch wenn
die Marke blau ist. Sie werden immer mit Text kombiniert.

## Kontrast (WCAG 2.2 AA, auf Weiß)

Navy 15,6 · Cyber Blue 4,8 · Digital Purple 7,1 · Sekundärtext 5,4 · OK 5,0 ·
Warn 5,7 · Info 8,1 · Danger 6,5. Cyan erreicht auf Weiß nur ~1,2 und ist deshalb
ausschließlich Dekoration.

## Typografie

| Rolle | Schrift | Größe | Hinweis |
| --- | --- | --- | --- |
| Überschriften | `Inter` 700 | 32–51 px (clamp), 24–34 px | keine Serifenschrift |
| Fließtext | `Inter` | 16–17 px, `line-height 1.6` | max. 72 Zeichen |
| Technische Kennungen (`tagId`, Codes, URLs) | `JetBrains Mono` | 12–15 px | `letter-spacing .02em` |
| Labels/Eyebrow | `Inter` 700 | 11–12 px | uppercase, `letter-spacing .18em`, `--mq-blue-500` |

Stacks (identisch in beiden Apps, keine Webfonts im Repo):

```css
--font-sans: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
--font-mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", "Consolas", monospace;
```

Ohne installierte Schriften greift die Systemschrift – bewusst, damit keine
Netzwerkabhängigkeit und keine CSP-Ausnahme nötig ist.

## Form und Raster

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--radius-card` | `14px` | Karten, Panels, Bereiche |
| `--radius-input` | `10px` | Buttons, Eingabefelder |
| `--radius-chip` | `999px` | Chips, Statuspillen, Navigationspillen |
| `--wrap` | `1120px` | Inhaltsbreite der Startseite |
| `--space-1 … --space-8` | 4, 8, 12, 16, 24, 32, 48, 64 px | Abstände |

- Kanten statt Schatten: 1-px-Rahmen; `box-shadow` nur als Fokusring/Scan-Glow.
- Blueprint-Raster: 24-px-Hairlines per CSS-Verlauf, kein Bild.
- Keine Pillen-Buttons; Chips und Navigation dürfen Pillenform haben.
- Keine Deko-Illustrationen, keine gedrehten Fotos.

## TAG-Paletten (Vorbereitung)

Die TAG-Darstellung nutzt dieselben Tokens als **Standard**. Später kommen
benutzerwählbare Paletten hinzu, die nur die `--tag-*`-Variablen setzen (siehe
`palettes/README.md`). Das App-Chrome bleibt davon unberührt.
