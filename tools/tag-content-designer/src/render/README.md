# `src/render` – paketförmiges Render-Modul

Dieser Ordner ist **kein** Teil der Editor-Oberfläche. Er enthält die Laufzeit-Sicht
auf ein TAG-Content-Template und ist so geschnitten, dass er später unverändert als
eigenes Workspace-Paket (`packages/tag-content-projection`, danach
`packages/tag-content-view`) ausgelagert werden kann.

## Grenze (durch `src/architecture.test.ts` erzwungen)

| Regel | Grund |
| --- | --- |
| `src/render/**` importiert **nichts** aus `src/{domain,ui,rich,preview,state}` | Der Ordner muss ohne Editor-Wissen verschiebbar sein |
| keine Imports aus `apps/**` (auch nicht testweise in Produktionscode) | Der Worker bleibt unabhängig; der Paritätstest importiert ihn nur zur Laufzeit |
| keine DOM-/Netzwerkzugriffe in `projection/**` | Die Projektion ist reine Funktion (Worker, Browser, Node) |

## Was hier liegt

| Pfad | Zweck |
| --- | --- |
| `projection/types.ts` | Struktureller Eingabevertrag; wird von `TagContentDocument` **und** `VDocument` erfüllt (kein Mapping) |
| `projection/canonical.ts` | Kanonische Serialisierung, Bytes, SHA-256 – identisch zu `domain/serialize.ts` und `workers/tag-content/canonical.ts` |
| `projection/project.ts` | `buildProjection` / `buildBlock` / `contentTexts` – verschoben aus `apps/tag-app/workers/tag-content/project.ts` |
| `projection/publish.ts` | `buildPublishDocument` – die Hülle, die der Publish tatsächlich speichert (`schema`, `tagId`, `tagNumericId`, `revision`) |
| `projection/parity.test.ts` | → liegt als `projection-parity.test.ts` im Tool-Wurzelverzeichnis: importiert den echten Worker-Code und beweist Byte-Gleichheit (außerhalb von `src`, damit `tsc --noEmit` nur das Tool prüft) |
| `view/` | Stufe 2: ein React-Renderer für `view.vault.blocks` + Items (noch nicht angelegt) |

## Umzug nach `packages/*` (später)

1. Ordner verschieben (`git mv src/render/projection packages/tag-content-projection/src`).
2. `apps/tag-app/workers/tag-content/project.ts` durch einen Re-Export ersetzen.
3. Importe im Designer und in der TAG-App auf den Paketnamen umstellen.
4. Paritätstest bleibt bestehen, bis der Worker das Paket direkt nutzt – danach wird er
   zum normalen Projektionstest.

Der Umzug ist mechanisch, weil der Ordner keine Editor-Abhängigkeiten hat.
