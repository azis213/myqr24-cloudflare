import type { ComponentType } from "react";
import type { TagRenderElement } from "./types";
import {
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
  type ElementProps,
} from "./elements";

/**
 * Zuordnung Blocktyp → Renderer. Die Schlüssel sind die Blocktypen der
 * App-Projektion (`buildBlock`); unbekannte Typen werden still übersprungen,
 * damit ein neuer Designer-Element-Typ keine bestehende Ansicht bricht.
 */
export const ELEMENT_RENDERERS: Record<string, ComponentType<ElementProps>> = {
  hero: HeroElement,
  text: TextElement,
  callout: CalloutElement,
  gallery: GalleryElement,
  documents: DocumentsElement,
  "external-link": ExternalLinkElement,
  image: ImageElement,
  document: DocumentElement,
  divider: DividerElement,
  notice: NoticeElement,
  "finder-form": FinderFormElement,
  contact: ContactElement,
  maintenance: MaintenanceElement,
};

export function rendererFor(type: string | undefined): ComponentType<ElementProps> | undefined {
  return type ? ELEMENT_RENDERERS[type] : undefined;
}

/** Rendert genau ein Element; ohne passenden Renderer bleibt der Platz leer. */
export function TagElementRenderer({ element }: { element: TagRenderElement }) {
  const Renderer = rendererFor(element.blockType) ?? rendererFor(element.elementType);
  return Renderer ? <Renderer element={element} /> : null;
}