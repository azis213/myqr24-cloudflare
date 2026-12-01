/**
 * Öffentliche API des Laufzeit-Renderers.
 *
 * Nur hier importieren (`../render/view`), damit der spätere Umzug nach
 * `packages/tag-content-view` ein Import-Wechsel bleibt.
 */

import "./view.css";

export { TagContentView } from "./TagContentView";
export type { TagContentViewProps } from "./TagContentView";
export { RichText } from "./RichTextView";
export { themeVariables, resolveColor } from "./theme";
export { breakpointForWidth, containerMaxWidth, effectiveColumns, effectiveSpan, layoutGap, placementOrder } from "./layout";
export { headingText, paragraphText } from "./richtext";
export type {
  ViewBlock,
  ViewBreakpoint,
  ViewContent,
  ViewDocument,
  ViewItem,
  ViewItemsByElement,
  ViewLayout,
  ViewMediaResolver,
  ViewSlot,
  ViewTheme,
  ViewVisibility,
} from "./types";
