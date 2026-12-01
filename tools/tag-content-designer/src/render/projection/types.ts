/**
 * Eingabevertrag der Projektion.
 *
 * Bewusst **strukturell** und ohne Import aus `../domain`: Sowohl der Designer
 * (`TagContentDocument` aus `domain/types.ts`) als auch der Worker (`VDocument`
 * aus `workers/tag-content/validate.ts`) erfüllen diese Typen ohne Mapping.
 * Dadurch bleibt der Ordner autark und später nach `packages/*` verschiebbar.
 *
 * Absichtlich locker typisierte Felder (`object`) sind reine Durchreich-Werte:
 * Die Projektion kopiert sie unverändert, interpretiert sie nicht.
 */

export type JsonObject = Record<string, unknown>;

export type Visibility = "public" | "shared" | "private" | "ownerOnly";

/** Effektiver Prinzipal der Laufzeit (Session-Scope bzw. API-Key). */
export type Principal = "scanner" | "guest" | "owner";

export type ItemMode = "none" | "dynamic";

/** Item-Fähigkeit eines Elements (`schemaVersion 4`). */
export interface ProjectionItems {
  mode: ItemMode;
  slotIds?: string[];
}

export interface ProjectionSlot {
  slotId: string;
  accepts: readonly string[];
  min: number;
  max: number;
  required: boolean;
  presentation?: object;
}

export interface ProjectionElementInput {
  elementId: string;
  elementType: string;
  displayOrder: number;
  visibility: Visibility;
  /** `true` = nur im Designer sichtbar, nicht in der Projektion. */
  hidden?: boolean;
  items: ProjectionItems;
  payload: JsonObject;
  placement?: object;
  style?: object;
  /** RichText; nur `paragraphs` wird gelesen (Klartextfelder). */
  content?: object;
  slots?: readonly ProjectionSlot[];
  actions?: object;
  bindings?: object;
  copy?: { label?: unknown; url?: unknown };
  editability?: object;
}

export interface ProjectionDocumentInput {
  schemaVersion: number;
  template: { name: string };
  shell: { presentation: string; features: readonly string[]; theme?: object };
  layout: object;
  elements: readonly ProjectionElementInput[];
}

/** Ein Element der Laufzeitprojektion (D1-Referenz + vollständige Nutzlast). */
export interface ProjectionElement {
  elementId: string;
  elementType: string;
  displayOrder: number;
  placement?: object;
  visibility: Visibility;
  items: ProjectionItems;
  payload: JsonObject;
}

export interface Projection {
  /** App-Sicht (`view.vault.blocks`), Grundlage des Renderers. */
  view: JsonObject;
  /** Vollständige Element-Nutzlasten (Items-API, Sichtbarkeit). */
  elements: ProjectionElement[];
}
