# myQR24 – App-Icons (zentrale Verwaltung)

Dieser Ordner ist die **einzige Quelle** für die App-Icons von TAG-App und home-app.
Die Anwendungen enthalten ausschließlich die generierten PNGs in ihrem `public/` und
kennen weder Design-Vorlagen noch Generierungsschritte.

**Siehe auch:** Farben, Typografie und Formen liegen in
[`../app-design/`](../app-design/README.md). Icons und Gestaltung bleiben getrennt:
hier entstehen die Bilder, dort die Markenregeln.

## Aufbau

```text
docs/50-Design/app-icons/
  assets/
    MyQR24-App-Icon-Master.png        Design-Master (quadratisch, Alpha, maßgeblich)
    reference/                        Ursprünge/Exporte, nur zur Nachvollziehbarkeit
      MyQR24_APP_ICON.jpeg
      Gemini_Generated_Image_Tardemark.jpeg
      Gemini_Generated_Image_94010974f680fc59.jpeg
      MyQR24-Icon-192.png
      MyQR24-Icon-512.png
  scripts/
    make-icons.mjs                    Master → gen-icons/ (Erzeugung)
    sync-icons.mjs                    gen-icons/ → Apps (Verteilung + Prüfung)
  gen-icons/                          erzeugte Dateien (versioniert, ~0,5 MB)
    qr-icon-192.png
    qr-icon-512.png
    qr-icon-1024.png
    apple-touch-icon-180.png
    maskable-512.png
```

## Dateinamen (Vertrag mit den Apps)

Beide Apps verwenden **dieselben Dateinamen**; nur das Verzeichnis unterscheidet sich:

| Datei | home-app | tag-app | Rolle |
| --- | --- | --- | --- |
| `qr-icon-192.png` | `public/brand/` | `public/` | Favicon, Manifest `any` (home: Header/Footer 32 px) |
| `qr-icon-512.png` | `public/brand/` | `public/` | Manifest `any` |
| `qr-icon-1024.png` | `public/brand/` | `public/` | Quelle/Pressemappe, **nicht** im Precache |
| `apple-touch-icon-180.png` | `public/brand/` | `public/` | iOS-Homescreen, deckend |
| `maskable-512.png` | `public/brand/` | `public/` | Manifest `maskable`, randlos, deckend |

Änderungen an diesem Vertrag erfordern Anpassungen in beiden Apps (Manifest, `_headers`,
Tests, Doku). `sync-icons.mjs` bricht ab, wenn alte Namen (`qr-icon.png`,
`app-icon-1024.png`) in einer App liegen.

## Ablauf

```pwsh
npm run icons:gen      # Master → gen-icons/ (misst die Kachel im Alpha-Kanal)
npm run icons:sync     # gen-icons/ → beide Apps (entfernt alte Namen)
npm run icons:check    # prüft beide Apps (Exitcode 1 bei Abweichung)
```

Einzeln: `npm run icons:sync -- --target tag`, `npm run icons:sync -- --gen`.

Nach dem Sync in den Apps prüfen und deployen:

```pwsh
npm test --workspace=@myqr24/home-app
npm test --workspace=@myqr24/tag-app
```

## Erzeugungsregeln

- **Master** ist `assets/MyQR24-App-Icon-Master.png`. Die Kachel wird über den Alpha-Kanal
  gemessen (Bounding-Box), damit ein neuer Export nie beschnitten wird.
- `qr-icon-192/512/1024` behalten den transparenten Rand (Alpha bleibt).
- `apple-touch-icon-180`: Kachel ohne Rand, transparente Ecken mit einem unscharf
  hochskalierten Eigenmotiv gefüllt, **deckend** (iOS zeigt sonst schwarze Ecken).
- `maskable-512`: **randlos** – die Kachel füllt das Icon (Motiv 100 %), transparente
  Kachelecken mit unscharfem Eigenmotiv gefüllt, **deckend**. Die Launcher-Maske schneidet
  die Ränder ab; auf exakt runden Masken werden dadurch auch die Klammernspitzen
  angeschnitten (bewusst akzeptiert). Über `--maskable-scale=0.9` (bzw. `MASKABLE_SCALE`)
  lässt sich das Motiv verkleinern, ohne Code zu ändern.
- PNG-Ausgabe ist verlustfrei komprimiert; sharp/libvips erzeugt Palette-PNGs mit
  `tRNS`-Alpha (3–5× kleiner als RGBA, weiche Kanten bleiben). Prüfungen erkennen
  Transparenz deshalb über `tRNS`, nicht nur über Farbtyp 6.

## Cache und Deployment

- home-app: `/brand/*` → `Cache-Control: public, max-age=604800` (7 Tage, keine
  `immutable`, weil die Dateinamen fest sind).
- tag-app: alle fünf Icons → `max-age=604800`; `qr-icon-1024.png` ist **nicht** im
  `APP_SHELL`. Liegen Icons im `APP_SHELL`, muss bei einer Änderung der `CACHE_NAME`
  erhöht werden.
- Icon-Änderungen werden erst mit dem nächsten Deploy der jeweiligen App sichtbar.
