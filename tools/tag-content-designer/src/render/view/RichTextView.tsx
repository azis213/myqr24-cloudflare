import type { CSSProperties, ReactNode } from "react";
import {
  clampHeadingLevel,
  groupBlocks,
  linkAttributes,
  normalizeHref,
  paragraphPresentation,
  runPresentation,
  type BlockNode,
  type ListItemNode,
} from "./richtext";
import type { ViewContent, ViewParagraph, ViewRun, ViewTable } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;
const BORDER_STYLES = ["solid", "dashed", "dotted"];

function Run({ run }: { run: ViewRun }) {
  const style = runPresentation(run) as CSSProperties;
  const href = normalizeHref(run.link?.href);
  const text = run.text.replace(/\n/gu, "\u2028");
  if (!href) return <span style={style}>{text}</span>;
  return (
    <a {...linkAttributes(href)} style={style} title={href}>
      {text}
    </a>
  );
}

/** Absatz oder – bei `heading` – eine Überschrift 1–5 mit denselben Absatz-Attributen. */
function ParagraphView({ paragraph }: { paragraph: ViewParagraph }) {
  const style = paragraphPresentation(paragraph) as CSSProperties;
  const runs = paragraph.runs ?? [];
  const children: ReactNode = runs.length === 0 ? <br /> : runs.map((run, index) => <Run key={index} run={run} />);
  if (paragraph.heading !== undefined) {
    const level = clampHeadingLevel(paragraph.heading);
    const Tag = `h${level}` as "h1";
    return (
      <Tag className={`tcv-rt-heading tcv-rt-heading-${level}`} data-level={level} style={style}>
        {children}
      </Tag>
    );
  }
  return (
    <p className="tcv-rt-paragraph" style={style}>
      {children}
    </p>
  );
}

function ListView({ kind, items }: { kind: "bullet" | "ordered"; items: ListItemNode[] }) {
  const children = items.map((item, index) => (
    <li key={index} className="tcv-rt-list-item">
      {item.paragraphs.map((paragraph, paragraphIndex) => (
        <ParagraphView key={`p${paragraphIndex}`} paragraph={paragraph} />
      ))}
      {item.children.map((child, childIndex) => (
        <BlockView key={`c${childIndex}`} block={child} />
      ))}
    </li>
  ));
  return kind === "ordered" ? (
    <ol className="tcv-rt-list tcv-rt-list-ordered">{children}</ol>
  ) : (
    <ul className="tcv-rt-list tcv-rt-list-bullet">{children}</ul>
  );
}

function TableView({ table }: { table: ViewTable }) {
  const border = table.border;
  const valid =
    !!border
    && typeof border.color === "string"
    && HEX.test(border.color)
    && typeof border.width === "number"
    && BORDER_STYLES.includes(String(border.style));
  const style = {
    borderCollapse: "collapse" as const,
    ...(valid
      ? {
          "--tcv-rt-border-color": border!.color,
          "--tcv-rt-border-style": String(border!.style),
          "--tcv-rt-border-width": `${border!.width}px`,
        }
      : {}),
  } as CSSProperties;
  const columns = table.columns ?? [];

  return (
    <div className="tcv-rt-table-wrap">
      <table className="tcv-rt-table" data-bordered={valid ? "true" : "false"} style={style}>
        <tbody>
          {(table.rows ?? []).map((row, rowIndex) => (
            <tr key={rowIndex}>
              {columns.map((column, columnIndex) => {
                const cell = row.cells?.[columnIndex] ?? { runs: [] };
                const cellStyle: CSSProperties = {
                  ...(column.align && column.align !== "start" ? { textAlign: column.align as CSSProperties["textAlign"] } : {}),
                  ...(cell.background && HEX.test(cell.background) ? { backgroundColor: cell.background } : {}),
                };
                const runs = cell.runs ?? [];
                const content = runs.length === 0 ? <br /> : runs.map((run, runIndex) => <Run key={runIndex} run={run} />);
                return row.header ? (
                  <th key={columnIndex} className="tcv-rt-cell" style={cellStyle}>
                    {content}
                  </th>
                ) : (
                  <td key={columnIndex} className="tcv-rt-cell" style={cellStyle}>
                    {content}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block }: { block: BlockNode }) {
  if (block.type === "table") return <TableView table={block.table} />;
  return block.type === "list" ? <ListView kind={block.kind} items={block.items} /> : <ParagraphView paragraph={block.paragraph} />;
}

/** Rendert den RichText eines Blocks – die einzige Textquelle des Dokuments. */
export function RichText({ content }: { content?: ViewContent }) {
  if (!content) return null;
  const blocks = groupBlocks(content.paragraphs ?? []);
  return (
    <div className="tcv-rt">
      {/* Altbestand (schemaVersion 1): Feld `heading` wird als Überschrift 3 gerendert. */}
      {content.heading ? (
        <h3 className="tcv-rt-heading tcv-rt-heading-3" data-level={3}>
          {content.heading}
        </h3>
      ) : null}
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </div>
  );
}
