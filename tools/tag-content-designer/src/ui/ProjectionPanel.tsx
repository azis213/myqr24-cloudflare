import { useEffect, useMemo, useState } from "react";
import { canonicalByteLength } from "../domain/serialize";
import type { TagContentDocument } from "../domain/types";
import {
  buildProjection,
  buildPublishDocument,
  buildPublishedDocument,
  byteLength,
  canonicalize,
  sha256Hex,
} from "../render/projection";

/** Grenzen des Publishers (`apps/tag-app/workers/tag-content/limits.ts`). */
const LIMIT_BYTES = 128 * 1024;
/** Weicher Hinweis: darüber wird auch die Projektion langsam zum Problem. */
const WARN_BYTES = 100 * 1024;
const REVISION_STORAGE_KEY = "myqr24.tcd.projection.revision";

const formatBytes = (value: number) =>
  `${value.toLocaleString("de-DE")} B (${(value / 1024).toFixed(1).replace(".", ",")} KiB)`;
const formatRatio = (value: number) => `${value.toFixed(2).replace(".", ",")}×`;

/**
 * Zeigt die Laufzeitprojektion als **Ziel-Dokument v3** und daneben, was der
 * Worker heute noch schreibt (v2). Damit ist „Template ↔ gespeichertes JSON"
 * sichtbar, ohne zu veröffentlichen (`D-62`/`D-63`).
 *
 * Die Byte-Gleichheit der Projektion mit dem Worker beweist
 * `projection-parity.test.ts`; die Schlankheit von v3 beweist `v3.test.ts`.
 */
export function ProjectionPanel({
  doc,
  tagId,
  tagNumericId,
}: {
  doc: TagContentDocument;
  tagId?: string;
  tagNumericId?: string;
}) {
  const [revision, setRevision] = useState(() => {
    const stored = window.localStorage.getItem(REVISION_STORAGE_KEY);
    return stored && /^[1-9][0-9]{0,8}$/.test(stored) ? stored : "1";
  });
  const [hash, setHash] = useState("");

  useEffect(() => {
    window.localStorage.setItem(REVISION_STORAGE_KEY, revision);
  }, [revision]);

  const revisionNumber = /^[1-9][0-9]{0,8}$/.test(revision.trim()) ? Number(revision.trim()) : undefined;

  const projection = useMemo(
    () => buildProjection({ document: doc, tagId: tagId ?? "", tagName: doc.template.name }),
    [doc, tagId],
  );
  // Ohne TAG-ID gehört keine Revision ins Dokument (sie ist TAG-gebunden).
  const revisionForDocument = tagId ? revisionNumber : undefined;
  const published = useMemo(
    () => buildPublishedDocument({ projection, tagId, revision: revisionForDocument }),
    [projection, tagId, revisionForDocument],
  );
  // v2 = das Format, das der Worker bis zum Gate schreibt (PWA liest es heute).
  const legacy = useMemo(
    () => buildPublishDocument({ projection, tagId, tagNumericId, revision: revisionNumber }),
    [projection, tagId, tagNumericId, revisionNumber],
  );

  const json = useMemo(() => canonicalize(published), [published]);
  const bytes = byteLength(json);
  const sourceBytes = canonicalByteLength(doc);
  const legacyBytes = byteLength(canonicalize(legacy.document));

  useEffect(() => {
    let active = true;
    void sha256Hex(json)
      .then((value) => {
        if (active) setHash(value);
      })
      .catch(() => {
        if (active) setHash("");
      });
    return () => {
      active = false;
    };
  }, [json]);

  const blockCount = published.blocks.length;
  const dynamicCount = published.blocks.filter((entry) => entry.items?.mode === "dynamic").length;
  const omitted = useMemo(() => countOmittedDefaults(projection), [projection]);
  const ratio = sourceBytes > 0 ? bytes / sourceBytes : 0;
  const percentOfLimit = Math.round((bytes / LIMIT_BYTES) * 100);
  const complete = Boolean(tagId && revisionNumber);


  return (
    <div className="panel">
      <h2>
        Ausgabe (v3) <span className="count">{formatBytes(bytes)} · {percentOfLimit} % von 128 KiB</span>
      </h2>
      <p className="hash">
        Quelle {formatBytes(sourceBytes)} → {formatRatio(ratio)} · {blockCount} Blöcke · {dynamicCount} dynamisch ·{" "}
        {blockCount - dynamicCount} statisch
      </p>
      <p className="hash">
        Defaults weggelassen: {omitted} · SHA-256: {hash ? `${hash.slice(0, 32)}…` : "–"}
      </p>

      <label className="field">
        <span>Revision (Publish erzeugt +1)</span>
        <input
          aria-label="Revision der Projektion"
          type="number"
          min="1"
          step="1"
          value={revision}
          onChange={(event) => setRevision(event.target.value)}
        />
      </label>

      {complete ? (
        <p className="hash" role="status">
          TAG {tagId} · Revision {revision} – so wird das Dokument gespeichert, sobald der Worker auf v3 umgestellt ist.
        </p>
      ) : (
        <p className="hash">
          TAG-ID im Publish-Dialog auflösen, damit ID und Revision im Dokument stehen. Die Bytes sind sonst nicht mit
          dem Publish vergleichbar.
        </p>
      )}

      <p className="hash">
        Heute gespeichert (v2): {formatBytes(legacyBytes)} · Einsparung {formatBytes(legacyBytes - bytes)}
      </p>

      {bytes > LIMIT_BYTES ? (
        <p className="errorbar" role="alert">
          {formatBytes(bytes)} überschreiten das Limit von 128 KiB – der Publish antwortet mit
          <code>413 payload_too_large</code>.
        </p>
      ) : bytes > WARN_BYTES ? (
        <p className="hash" role="status">
          Projektion über 100 KiB – Template vereinfachen.
        </p>
      ) : null}

      <details>
        <summary>JSON anzeigen</summary>
        <textarea className="json" readOnly value={json} rows={14} spellCheck={false} />
      </details>
      <button type="button" className="secondary" onClick={() => void navigator.clipboard?.writeText(json)}>
        Projektion kopieren
      </button>
    </div>
  );
}

/**
 * Zählt die weggelassenen Defaults (Sichtbarkeit, Span, Order, Items, Slots,
 * Payload) – ein direktes Maß für die Schlankheit des Dokuments.
 */
function countOmittedDefaults(projection: ReturnType<typeof buildProjection>): number {
  const blocks = (projection.view.vault as { blocks: Array<Record<string, unknown>> }).blocks;
  const columns = Number((projection.view.layout as { columns?: unknown } | undefined)?.columns) || 12;
  let count = 0;
  for (const block of blocks) {
    if ((block.visibility ?? "public") === "public") count += 1;
    const span = (block.placement as { span?: Record<string, number> } | undefined)?.span;
    if (!span || Object.values(span).every((value) => value === columns)) count += 1;
    const order = (block.placement as { order?: Record<string, number> } | undefined)?.order;
    if (!order || new Set(Object.values(order)).size === 1) count += 1;
    if ((block.items as { mode?: string } | undefined)?.mode !== "dynamic") count += 1;
    if (!Array.isArray(block.slots) || block.slots.length === 0) count += 1;
    if (!block.options || Object.keys(block.options as Record<string, unknown>).length === 0) count += 1;
  }
  return count;
}
