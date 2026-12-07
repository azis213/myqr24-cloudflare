import { useMemo, useState } from "react";
import type { Principal, TagContentDocument } from "../domain/types";
import { buildProjection, buildPublishedDocument } from "../render/projection";
import { TagContentView } from "../render/view";
import type { ViewActionEvent } from "../render/view/types";
import type { TagSample } from "../preview/sample";
import { sampleItems } from "./viewAdapter";

/**
 * Modus „Ausgabe": rendert **ausschließlich** das v3-Laufzeitdokument, also das,
 * was der Publish speichert (`buildPublishedDocument`). Kein `element.payload`,
 * keine Editor-Badges – damit lässt sich die Laufzeit im Designer prüfen.
 */
export function OutputView({
  doc,
  widthPx,
  sample,
  principal,
  tagId,
}: {
  doc: TagContentDocument;
  widthPx: number;
  sample: TagSample | null;
  principal: Principal;
  tagId?: string;
}) {
  const document = useMemo(() => {
    const projection = buildProjection({ document: doc, tagId: tagId ?? "", tagName: doc.template.name });
    return buildPublishedDocument({ projection, tagId });
  }, [doc, tagId]);

  const items = useMemo(() => sampleItems(doc, sample, principal), [doc, sample, principal]);
  const [notice, setNotice] = useState("");

  const handleAction = (event: ViewActionEvent) => {
    const label = event.kind === "upload" ? "Hochladen" : event.kind === "delete" ? "Löschen" : "Download";
    setNotice(`${label} ist hier eine Vorschau – echt geht es im Tab „Live-TAG“.`);
  };

  return (
    <div className="output-preview" data-mode="output">
      {notice ? (
        <p className="publish-admin-note" role="status">
          {notice}
        </p>
      ) : null}
      <TagContentView
        document={document}
        items={items}
        widthPx={widthPx}
        principal={principal}
        onAction={handleAction}
      />
    </div>
  );
}
