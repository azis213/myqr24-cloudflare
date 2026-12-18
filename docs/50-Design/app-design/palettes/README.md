# TAG-Paletten (Vorbereitung)

Dieser Ordner ist für die späteren, benutzerwählbaren Farbpaletten der
TAG-Darstellung reserviert. **Heute enthält er noch keine Paletten** – die
TAG-App nutzt die Markenpalette als Standard (`BRAND_PALETTE` in
`apps/tag-app/src/rendering/palette.ts`).

## Farbmodell

Eine Palette füllt genau die Variablen, die auch ein TAG-Theme setzt:

| Variable | Bedeutung |
| --- | --- |
| `background` | Seitenfläche des TAG-Panels |
| `surface` | Karten und Inhaltsflächen |
| `text` | Fließtext |
| `mutedText` | Sekundärtext, Metadaten |
| `heading` | Überschriften |
| `accent` | Akzent (Buttons, aktive Tabs, Fortschritt) |
| `accentText` | Text auf `accent` |
| `border` | Linien und Rahmen |

Dazu optional Typografie: `typography.fontFamily`, `headingScale`, `bodySize`,
`lineHeight`.

## Vorrang

1. App-Chrome (`--mq-*`) – unverändert.
2. Standard-Palette (Marke, hell/dunkel).
3. Gewählte TAG-Palette.
4. TAG-Theme aus Nutzdaten.
5. Element-Overrides.

## Aufbau einer Palette (Ziel)

```json
{
  "id": "default",
  "name": "myQR24",
  "colorMode": "light",
  "colors": {
    "background": "#F4F7FC",
    "surface": "#FFFFFF",
    "text": "#0F1B2D",
    "mutedText": "#5A6B84",
    "heading": "#0A2540",
    "accent": "#0066FF",
    "accentText": "#FFFFFF",
    "border": "#DCE4F0"
  }
}
```

Später kommt je Palette eine Markdown-Datei mit Vorschaubild und
Kontrastprüfung dazu. Paletten müssen WCAG 2.2 AA erfüllen (Text ≥ 4.5:1,
Großtext ≥ 3:1); die Prüfung wird als Test umgesetzt.

## Bezug zu bestehenden Daten

- `RenderTheme.colors` in `apps/tag-app/src/rendering/types.ts` ist bereits der
  Übergabepunkt; die Palette setzt nur dessen Standardwerte.
- Der TAG-Content-Designer kennt `palette.custom` (max. 24 Farben, `#rrggbb`)
  und Palettentoken in RichText – eigene Paletten können diese Tokens bedienen,
  ohne das Datenformat zu ändern.
