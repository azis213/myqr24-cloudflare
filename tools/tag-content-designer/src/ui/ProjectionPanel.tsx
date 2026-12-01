import { useEffect, useMemo, useState } from "react";
import { canonicalByteLength } from "../domain/serialize";
import type { TagContentDocument } from "../domain/types";
import { buildProjection, buildPublishDocument, byteLength, canonicalize, sha256Hex } from "../render/projection";

/** Grenzen des Publishers (`apps/tag-app/workers/tag-content/limits.ts`). */
const LIMIT_BYTES = 128 * 1024;
/** Effektive Template-Grenze: die Projektion ist typisch 1,4–1,9× größer (`D-29`). */
const WARN_BYTES = 70 * 1024;
const REVISION_STORAGE_KEY = "myqr24.tcd.projection.revision";

const formatBytes = (value: number) => `${value.toLocaleString("de-DE")} B (${(value / 1024).toFixed(1).replace(".", ",")} KiB)`;
const formatRatio = (value: number) => `${value.toFixed(2).replace(".", ",")}×`;

/**
 * Zeigt die Laufzeitprojektion und – bei vollständigen TAG-Angaben – exakt das
 * Dokument, das der Publish nach R2 schreibt. Damit ist „Template ↔ gespeichertes
 * JSON" sichtbar, ohne die TAG-App zu bemühen (`D-62`/`D-63`).
 *
 * Die Byte-Gleichheit mit dem Worker beweist `projection-parity.test.ts`.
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
  const { document: envelope, complete } = useMemo(
    () => buildPublishDocument({ projection, tagId, tagNumericId, revision: revisionNumber }),
    [projection, tagId, tagNumericId, revisionNumber],
  );
  const json = useMemo(() => canonicalize(envelope), [envelope]);
  const bytes = byteLength(json);
  const sourceBytes = canonicalByteLength(doc);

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

  const blocks = (projection.view.vault as { blocks: unknown[] }).blocks.length;
  const elementCount = projection.elements.length;
  const dynamicCount = projection.elements.filter((entry) => entry.items.mode === "dynamic").length;
  const staticCount = elementCount - dynamicCount;
  const ratio = sourceBytes > 0 ? bytes / sourceBytes : 0;
  const percentOfLimit = Math.round((bytes / LIMIT_BYTES) * 100);

  return (
    <div className="panel">
      <h2>
        Projektion <span className="count">{formatBytes(bytes)} · {percentOfLimit} % von 128 KiB</span>
      </h2>
      <p className="hash">
        Quelle {formatBytes(sourceBytes)} → {formatRatio(ratio)} · {blocks} Blöcke · {elementCount} Elemente ·{" "}
        {dynamicCount} dynamisch · {staticCount} statisch
      </p>
      <p className="hash">
        SHA-256 {complete ? "Publish-Dokument" : "ohne TAG-Bezug"}: {hash ? `${hash.slice(0, 32)}…` : "–"}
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
          TAG {tagId} · Revision {revision} – diese Bytes schreibt der Publish.
        </p>
      ) : (
        <p className="hash">
          TAG-ID im Publish-Dialog auflösen, damit die exakten Publish-Bytes erscheinen. Ohne TAG-Bezug fehlen
          <code>schema</code>, <code>tagId</code>, <code>tagNumericId</code> und <code>revision</code>.
        </p>
      )}

      {bytes > LIMIT_BYTES ? (
        <p className="errorbar" role="alert">
          {formatBytes(bytes)} überschreiten das Limit von 128 KiB – der Publish antwortet mit
          <code>413 payload_too_large</code>.
        </p>
      ) : bytes > WARN_BYTES ? (
        <p className="hash" role="status">
          Nähert sich dem 128-KiB-Limit. Prüfe, ob sich das Template vereinfachen lässt (`D-29`).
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
