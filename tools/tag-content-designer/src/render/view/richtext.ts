import type { ViewContentBlock, ViewParagraph, ViewRun, ViewTable } from "./types";

/**
 * RichText-Präsentation für den Laufzeit-Renderer.
 *
 * Zeilengleiche Kopie der reinen Helfer aus `domain/richtext.ts` (dort hängt die
 * Editor- und Validierungssicht dran). Die Kopie ist nötig, weil `render/**`
 * nichts aus `domain/` importieren darf, damit der Ordner paketfähig bleibt.
 * `view-parity.test.ts` vergleicht beide Implementierungen für Fixtures; driftet
 * eine Seite, bricht der Test.
 */

export const FONT_STACKS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace',
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const MARK_ORDER = ["bold", "italic", "underline"] as const;
const SAFE_PROTOCOLS = new Set(["https:", "mailto:"]);
const FONT_SIZE_SCALE = [12, 14, 16, 18, 20, 24, 28, 32];
const FONT_FAMILIES = ["sans", "serif", "mono"];
const LINE_HEIGHT_SCALE = [1, 1.15, 1.3, 1.5, 1.75, 2];
const TEXT_ALIGNS = ["start", "center", "end"];
const HEADING_LEVELS = [1, 2, 3, 4, 5];
const MAX_INDENT = 3;
const MAX_LIST_LEVEL = 3;
const DEFAULT_HEADING_LEVEL = 3;

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX_COLOR.test(value);

export const isFontSize = (value: unknown): boolean =>
  typeof value === "number" && FONT_SIZE_SCALE.includes(value);

export const isFontFamily = (value: unknown): boolean =>
  typeof value === "string" && FONT_FAMILIES.includes(value);

export const isLineHeight = (value: unknown): boolean =>
  typeof value === "number" && LINE_HEIGHT_SCALE.includes(value);

export const isTextAlign = (value: unknown): boolean =>
  typeof value === "string" && TEXT_ALIGNS.includes(value);

export const isListKind = (value: unknown): value is "bullet" | "ordered" =>
  value === "bullet" || value === "ordered";

export function clampIndent(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(MAX_INDENT, Math.max(0, Math.round(value)));
}

export function clampListLevel(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(MAX_LIST_LEVEL, Math.max(0, Math.round(value)));
}

/** Begrenzt auf 1–5; unbrauchbare Werte fallen auf die Standardebene zurück. */
export function clampHeadingLevel(value: unknown): number {
  return typeof value === "number" && HEADING_LEVELS.includes(value) ? value : DEFAULT_HEADING_LEVEL;
}

/** Link-Allowlist: ausschließlich `https:` und `mailto:`. */
export function normalizeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (href.length === 0 || href.length > 300) return null;
  if (/[\s<>"'`\\\u0000-\u001f]/.test(href)) return null;
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return null;
  }
  return SAFE_PROTOCOLS.has(parsed.protocol) ? href : null;
}

export function linkAttributes(href: string): { href: string; target: string; rel: string } {
  return { href, target: "_blank", rel: "noopener noreferrer nofollow" };
}

export function markNames(run: ViewRun): string[] {
  const present = (run.marks ?? []).map((mark) => mark.type);
  return MARK_ORDER.filter((name) => present.includes(name));
}

export interface RunPresentation {
  fontWeight?: number;
  fontStyle?: "italic";
  textDecoration?: "underline";
  color?: string;
  backgroundColor?: string;
  fontSize?: string;
  fontFamily?: string;
}

export function runPresentation(run: ViewRun): RunPresentation {
  const style: RunPresentation = {};
  const marks = new Set(markNames(run));
  if (marks.has("bold")) style.fontWeight = 700;
  if (marks.has("italic")) style.fontStyle = "italic";
  if (marks.has("underline")) style.textDecoration = "underline";
  if (isHexColor(run.color)) style.color = run.color;
  if (isHexColor(run.background)) style.backgroundColor = run.background;
  if (isFontSize(run.fontSize)) style.fontSize = `${run.fontSize}px`;
  if (isFontFamily(run.fontFamily)) style.fontFamily = FONT_STACKS[run.fontFamily as string];
  return style;
}

export interface ParagraphPresentation {
  textAlign?: "start" | "center" | "end";
  lineHeight?: number;
  paddingLeft?: string;
}

export function paragraphPresentation(paragraph: ViewParagraph): ParagraphPresentation {
  const style: ParagraphPresentation = {};
  if (isTextAlign(paragraph.align)) style.textAlign = paragraph.align as "start" | "center" | "end";
  if (isLineHeight(paragraph.lineHeight)) style.lineHeight = paragraph.lineHeight as number;
  const indent = clampIndent(paragraph.indent);
  if (indent > 0) style.paddingLeft = `${indent * 1.25}rem`;
  return style;
}

export function isTableBlock(block: ViewContentBlock | undefined): block is ViewTable {
  return !!block && (block as ViewTable).type === "table";
}

export interface ListItemNode {
  paragraphs: ViewParagraph[];
  children: BlockNode[];
}

export type BlockNode =
  | { type: "paragraph"; paragraph: ViewParagraph }
  | { type: "list"; kind: "bullet" | "ordered"; items: ListItemNode[] }
  | { type: "table"; table: ViewTable };

/**
 * Normalisiert Listensprünge: eine Liste beginnt höchstens eine Ebene tiefer als
 * der vorherige Absatz (identisch zu `domain/richtext.ts`).
 */
function normalizeListLevels(blocks: ViewContentBlock[]): ViewContentBlock[] {
  let previousLevel = -1;
  return blocks.map((block) => {
    if (isTableBlock(block)) {
      previousLevel = -1;
      return block;
    }
    if (!block.list) {
      previousLevel = -1;
      return block;
    }
    const desired = clampListLevel(block.list.level);
    const level = Math.min(desired, previousLevel + 1);
    previousLevel = level;
    return level === block.list.level ? block : { ...block, list: { ...block.list, level } };
  });
}

function collectList(
  paragraphs: ViewParagraph[],
  start: number,
  level: number,
  kind: "bullet" | "ordered",
): { node: BlockNode; next: number } {
  const items: ListItemNode[] = [];
  let index = start;
  while (index < paragraphs.length) {
    const paragraph = paragraphs[index];
    if (!paragraph.list || paragraph.list.kind !== kind) break;
    if (clampListLevel(paragraph.list.level) !== level) break;

    const item: ListItemNode = { paragraphs: [paragraph], children: [] };
    index += 1;

    while (index < paragraphs.length) {
      const child = paragraphs[index];
      if (!child.list || clampListLevel(child.list.level) <= level) break;
      const childResult = collectList(paragraphs, index, level + 1, child.list.kind);
      item.children.push(childResult.node);
      index = childResult.next;
    }

    items.push(item);
  }

  return { node: { type: "list", kind, items }, next: index === start ? start + 1 : index };
}

/** Gruppiert flache Blöcke zu Absatz-, Listen- und Tabellenblöcken. */
export function groupBlocks(blocks: ViewContentBlock[] = []): BlockNode[] {
  const normalized = normalizeListLevels(blocks);
  const result: BlockNode[] = [];
  let index = 0;
  while (index < normalized.length) {
    const block = normalized[index];
    if (isTableBlock(block)) {
      result.push({ type: "table", table: block });
      index += 1;
      continue;
    }
    // Überschriften stehen immer allein – sie werden nie Teil einer Liste.
    if (!block.list || block.heading !== undefined) {
      result.push({ type: "paragraph", paragraph: block });
      index += 1;
      continue;
    }
    const collected = collectList(normalized as ViewParagraph[], index, clampListLevel(block.list.level), block.list.kind);
    result.push(collected.node);
    index = collected.next;
  }
  return result;
}

/** Klartext eines Absatzes (für Ableitungen wie Titel und ARIA-Labels). */
export function paragraphText(paragraph: ViewParagraph | undefined): string {
  return (paragraph?.runs ?? []).map((run) => run.text).join("");
}

/** Klartext des ersten Absatzes mit `heading` – ersetzt das frühere `title`-Feld. */
export function headingText(content: { paragraphs?: ViewContentBlock[] } | undefined): string | undefined {
  for (const block of content?.paragraphs ?? []) {
    if (!isTableBlock(block) && block.heading !== undefined) {
      const text = paragraphText(block).trim();
      if (text.length > 0) return text;
    }
  }
  return undefined;
}
