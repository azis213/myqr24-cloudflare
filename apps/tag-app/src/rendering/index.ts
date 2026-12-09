/**
 * Öffentliche API des Rendering-Moduls.
 *
 * Verwendung in der App:
 *   const document = await loadTagRenderDocument(tagId);
 *   <TagContentRenderer document={document} statusSlot={<TagStatusPanel ... />} />
 *
 * Das Modul haengt an keinem globalen Zustand; es bekommt ein Dokument und
 * rendert es. Damit ist es unabhängig testbar und später in ein eigenes
 * Paket verschiebbar.
 */

export * from "./types";

export { TagContentRenderer, useContainerWidth } from "./TagContentRenderer";
export type { TagContentRendererProps } from "./TagContentRenderer";
export { TagRenderFrame, featureLabel, presentationLabel } from "./TagRenderFrame";
export type { TagRenderFrameProps } from "./TagRenderFrame";
export { ELEMENT_RENDERERS, TagElementRenderer, rendererFor } from "./TagElementRenderer";

export {
  CalloutElement,
  ContactElement,
  DividerElement,
  DocumentElement,
  DocumentsElement,
  ExternalLinkElement,
  FinderFormElement,
  GalleryElement,
  HeroElement,
  ImageElement,
  MaintenanceElement,
  NoticeElement,
  TextElement,
} from "./elements";
export type { ElementProps } from "./elements";

export { RichText } from "./RichText";
export type { RichTextProps } from "./RichText";
export { MediaGallery, mediaEntries } from "./MediaGallery";
export type { GalleryEntry, MediaGalleryProps } from "./MediaGallery";
export { DocumentList, documentEntries } from "./DocumentList";
export type { DocumentEntry } from "./DocumentList";

export { buildRenderElements, renderLayout, summarizeRenderDocument } from "./document";
export { selectItems, slotCapacity } from "./items";
export { PADDING, elementSurfaceStyle, headingStyle, themeVariables } from "./theme";
export {
  breakpointForWidth,
  containerMaxWidth,
  effectiveColumns,
  effectiveSpan,
  gridItemStyle,
  layoutGap,
  placementOrder,
} from "./layout";
export { asArray, asFiniteNumber, asRecord, asText, asTrimmedText, externalUrl, isHexColor, mediaUrl } from "./values";