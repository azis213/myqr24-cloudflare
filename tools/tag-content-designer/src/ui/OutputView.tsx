import { useMemo } from "react";
import type { Principal, TagContentDocument } from "../domain/types";
import { buildProjection, buildPublishedDocument } from "../render/projection";
import { TagContentView } from "../render/view";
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

  return (
    <div className="output-preview" data-mode="output">
      <TagContentView document={document} items={items} widthPx={widthPx} principal={principal} />
    </div>
  );
}
