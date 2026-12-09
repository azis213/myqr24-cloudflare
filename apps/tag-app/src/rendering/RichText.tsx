import type { CSSProperties, ReactNode } from "react";
import type { RichTextContent, RichTextMark, RichTextParagraph, RichTextRun, RichTextTable } from "./types";
import { asArray, asText, isHexColor } from "./values";

const LINK_PROTOCOL = /^(https:\/\/|mailto:)/i;
const SAFE_LENGTH = /^(?:[0-9]+(?:\.[0-9]+)?)(?:px|rem|em)$/;

function linkHref(mark: RichTextMark): string | undefined {
  const value = mark.href ?? mark.url;
  return typeof value === "string" && LINK_PROTOCOL.test(value) ? value : undefined;
}

function renderRun(run: RichTextRun, index: number): ReactNode {
  if (run.type === "hardBreak") return <br key={`br-${index}`} />;

  let result: ReactNode = asText(run.text);
  for (const mark of asArray<RichTextMark>(run.marks)) {
    if (!mark || typeof mark.type !== "string") continue;
    if (mark.type === "bold") result = <strong key={`${index}-bold`}>{result}</strong>;
    else if (mark.type === "italic") result = <em key={`${index}-italic`}>{result}</em>;
    else if (mark.type === "underline") result = <u key={`${index}-underline`}>{result}</u>;
    else if (mark.type === "strike") result = <s key={`${index}-strike`}>{result}</s>;
    else if (mark.type === "highlight") result = <mark key={`${index}-highlight`}>{result}</mark>;
    else if (mark.type === "code") result = <code key={`${index}-code`}>{result}</code>;
    else if (mark.type === "link") {
      const href = linkHref(mark);
      if (href) {
        const external = href.startsWith("https:");
        result = (
          <a
            href={href}
            key={`${index}-link`}
            rel={external ? "noreferrer" : undefined}
            target={external ? "_blank" : undefined}
          >
            {result}
          </a>
        );
      }
    } else if (mark.type === "textStyle") {
      const style: CSSProperties = {};
      if (isHexColor(mark.color)) style.color = mark.color;
      if (typeof mark.fontSize === "string" && SAFE_LENGTH.test(mark.fontSize)) style.fontSize = mark.fontSize;
      if (Object.keys(style).length > 0) result = <span key={`${index}-style`} style={style}>{result}</span>;
    }
  }

  return <span key={`run-${index}`}>{result}</span>;
}

function paragraphStyle(block: RichTextParagraph): CSSProperties {
  return {
    ...(block.align ? { textAlign: block.align === "start" ? "left" : block.align === "end" ? "right" : "center" } : {}),
    ...(typeof block.indent === "number" ? { marginInlineStart: `${Math.min(3, Math.max(0, block.indent))}rem` } : {}),
    ...(typeof block.lineHeight === "number" && block.lineHeight >= 1 && block.lineHeight <= 3
      ? { lineHeight: block.lineHeight }
      : {}),
  };
}

function RichTable({ table }: { table: RichTextTable }) {
  return (
    <div className="rich-table-wrap">
      <table className="rich-table">
        <tbody>
          {asArray<Record<string, unknown>>(table.rows).map((rawRow, rowIndex) => {
            const header = rawRow.header === true;
            const Cell = header ? "th" : "td";
            return (
              <tr key={`row-${rowIndex}`}>
                {asArray<Record<string, unknown>>(rawRow.cells).map((rawCell, cellIndex) => {
                  const align = asArray<Record<string, unknown>>(table.columns)[cellIndex]?.align;
                  const style: CSSProperties = {
                    ...(isHexColor(rawCell.background) ? { backgroundColor: rawCell.background } : {}),
                    ...(align === "start" ? { textAlign: "left" } : align === "center" ? { textAlign: "center" } : align === "end" ? { textAlign: "right" } : {}),
                  };
                  return (
                    <Cell key={`cell-${cellIndex}`} style={style}>
                      {asArray<RichTextRun>(rawCell.runs).map(renderRun)}
                    </Cell>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Group =
  | { kind: "list"; ordered: boolean; items: RichTextParagraph[] }
  | { kind: "block"; block: RichTextParagraph }
  | { kind: "table"; table: RichTextTable };

/** Aufeinanderfolgende Listenpunkte werden zu einer Liste zusammengefasst. */
function groupBlocks(paragraphs: Array<RichTextParagraph | RichTextTable>): Group[] {
  const groups: Group[] = [];
  for (const entry of paragraphs) {
    if (!entry || typeof entry !== "object") continue;
    if ((entry as RichTextTable).type === "table") {
      groups.push({ kind: "table", table: entry as RichTextTable });
      continue;
    }
    const block = entry as RichTextParagraph;
    const ordered = block.list?.kind === "ordered";
    const previous = groups[groups.length - 1];
    if (block.list && previous?.kind === "list" && previous.ordered === ordered) previous.items.push(block);
    else if (block.list) groups.push({ kind: "list", ordered, items: [block] });
    else groups.push({ kind: "block", block });
  }
  return groups;
}

export interface RichTextProps {
  content?: RichTextContent;
  /** Klartext-Ersatz, wenn strukturierter Inhalt fehlt. */
  fallback?: ReactNode;
  className?: string;
}

/**
 * Rendert strukturierten RichText des TAG-Dokuments. Nur bekannte Marks und
 * sichere Protokolle werden ausgegeben; alles andere bleibt Text.
 */
export function RichText({ content, fallback, className }: RichTextProps) {
  const paragraphs = content?.paragraphs;
  if (!Array.isArray(paragraphs) || paragraphs.length === 0) return fallback ? <>{fallback}</> : null;

  const groups = groupBlocks(paragraphs);
  return (
    <div className={`rich-text${className ? ` ${className}` : ""}`}>
      {groups.map((group, index) => {
        if (group.kind === "table") return <RichTable key={`table-${index}`} table={group.table} />;
        if (group.kind === "block") {
          const block = group.block;
          const children = asArray<RichTextRun>(block.runs).map(renderRun);
          if (typeof block.heading === "number" && block.heading >= 1 && block.heading <= 5) {
            const Heading = `h${Math.round(block.heading)}` as "h1";
            return <Heading key={`heading-${index}`} style={paragraphStyle(block)}>{children}</Heading>;
          }
          return <p key={`paragraph-${index}`} style={paragraphStyle(block)}>{children}</p>;
        }
        const List = group.ordered ? "ol" : "ul";
        return (
          <List key={`list-${index}`} style={paragraphStyle(group.items[0])}>
            {group.items.map((item, itemIndex) => (
              <li key={`item-${itemIndex}`} style={{ marginInlineStart: `${Math.max(0, item.list?.level ?? 0) * 1.25}rem` }}>
                {asArray<RichTextRun>(item.runs).map(renderRun)}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}