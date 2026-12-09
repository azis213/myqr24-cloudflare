/**
 * Lokale Seed- und Importdaten der TAG Application API.
 *
 * Der Seed läuft ausschließlich im lokalen Docker-Stack (`app-api.local.ts`) und
 * schreibt über die echten Worker-Bindings (`APP_DB`, `PRIVATE_CONTENT`). Damit
 * prüft die lokale Umgebung exakt dieselben Pfade wie Staging: D1-Zeilen,
 * R2-Objekte, PIN-Hash und Sichtbarkeitsprojektion.
 *
 * Zwei Datenquellen:
 * 1. **Fixtures** (`LOCAL_TAG_FIXTURES`): frei erfundene TAGs mit eigenen IDs
 *    (`ab12cd`, `htalck1wk3`, `7vm5m66gvt`, `h3hv59rxds`). Sie dürfen jederzeit
 *    neu geschrieben werden.
 * 2. **Import** (`importTagContent`): gespiegelte, bereits veröffentlichte TAGs
 *    (siehe `test/00-Test-Scripts/mirror-staging-tags.ps1`). Ein Import
 *    überschreibt niemals einen vorhandenen Stand, außer `replace` ist gesetzt.
 *
 * `PROTECTED_TAG_IDS` schützt die vom Betreiber publizierten TAGs davor, jemals
 * von einem Fixture überschrieben zu werden.
 */
import type { AppApiEnv } from "./app-api";
import { tagContentFileKey, tagItemOriginalKey } from "./content-paths";
import { hashPin } from "./pin-hash";

const NOW = "2026-11-17T00:00:00.000Z";

/** Vom Betreiber publizierte TAGs: nur lesen/importieren, nie per Fixture überschreiben. */
export const PROTECTED_TAG_IDS: readonly string[] = ["g3brcxowbb", "nk6tfgiery", "56cvus01p4"];

/** Basis der lokal vergebenen Numeric-IDs für importierte TAGs (oberhalb der Staging-Range). */
const IMPORT_NUMERIC_BASE = 101_559_956_670_000;
const TAG_NUMERIC_MAX = 3_656_158_440_062_975;


/* ------------------------------------------------------------------- PNG --- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let low = 1;
  let high = 0;
  for (const byte of bytes) {
    low = (low + byte) % 65521;
    high = (high + low) % 65521;
  }
  return ((high << 16) | low) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) chunk[4 + index] = type.charCodeAt(index);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/**
 * zlib-Container mit unkomprimierten Deflate-Blöcken ("stored").
 *
 * Der Seed soll ohne zusätzliche Abhängigkeit und ohne WebAssembly auskommen;
 * „stored" ist gültiges Deflate und erzeugt ein echtes PNG, das der Browser
 * anzeigt. Die Bilder sind klein (96x96), deshalb ist die Größe unkritisch.
 */
function zlibStored(raw: Uint8Array): Uint8Array {
  const blockSize = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / blockSize));
  const output = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  output[0] = 0x78;
  output[1] = 0x01;
  let offset = 2;
  for (let index = 0; index < blockCount; index += 1) {
    const start = index * blockSize;
    const length = Math.min(blockSize, raw.length - start);
    output[offset] = index === blockCount - 1 ? 1 : 0;
    output[offset + 1] = length & 0xff;
    output[offset + 2] = (length >>> 8) & 0xff;
    output[offset + 3] = ~length & 0xff;
    output[offset + 4] = (~length >>> 8) & 0xff;
    output.set(raw.subarray(start, start + length), offset + 5);
    offset += 5 + length;
  }
  new DataView(output.buffer).setUint32(offset, adler32(raw));
  return output;
}

/** Deterministisches Testbild: Karomuster in der TAG-Farbe. */
function testPng(width: number, height: number, rgb: readonly [number, number, number]): Uint8Array {
  const stride = 1 + width * 3;
  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = y * stride + 1 + x * 3;
      const tile = (Math.floor(x / 16) + Math.floor(y / 16)) % 2 === 0;
      const delta = tile ? 0 : 56;
      raw[offset] = Math.min(255, rgb[0] + delta);
      raw[offset + 1] = Math.min(255, rgb[1] + delta);
      raw[offset + 2] = Math.min(255, rgb[2] + delta);
    }
  }

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = 8;
  header[9] = 2;

  const chunks = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlibStored(raw)),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    png.set(chunk, offset);
    offset += chunk.length;
  }
  return png;
}

type Visibility = "public" | "shared" | "private" | "ownerOnly";
type ProtectionMode = "public" | "pin_required";

/* --------------------------------------------------------------- Fixtures -- */

interface BlockSpec {
  elementId: string;
  type: string;
  displayOrder: number;
  visibility?: Visibility;
  title?: string;
  subtitle?: string;
  text?: string;
  description?: string;
  tone?: "info" | "notice" | "safety";
  label?: string;
  url?: string;
  paragraphs?: string[];
  content?: Record<string, unknown>;
  options?: Record<string, unknown>;
  slots?: Array<Record<string, unknown>>;
  images?: Array<Record<string, unknown>>;
  documents?: Array<Record<string, unknown>>;
  itemsMode?: "none" | "dynamic";
  itemSlotIds?: string[];
  style?: Record<string, unknown>;
  placement?: Record<string, unknown>;
}

interface ItemFixture {
  contentId: number;
  type: "image" | "document";
  title: string;
  altText: string;
  filename: string;
  elementId: string;
  visibility: Visibility;
  displayOrder: number;
  rgb: readonly [number, number, number];
}

interface TagFixture {
  base36Id: string;
  numericId: number;
  revision: number;
  protectionMode: ProtectionMode;
  accessVersion: number;
  displayName: string;
  presentation: string;
  pin?: string;
  blocks: BlockSpec[];
  items?: ItemFixture[];
}

const GALLERY_SLOTS = [{ slotId: "images", accepts: ["image"], min: 0, max: 12, required: false }];
const IMAGE_SLOTS = [{ slotId: "image", accepts: ["image"], min: 0, max: 12, required: false }];

const ALPHA_TEXT = {
  paragraphs: [
    { heading: 2, runs: [{ text: "Willkommen bei Testtag Alpha" }] },
    {
      runs: [
        { text: "Diese Ansicht kommt aus der lokalen D1-/R2-Projektion der TAG Application API. " },
        { text: "Fett", marks: [{ type: "bold" }] },
        { text: ", " },
        { text: "kursiv", marks: [{ type: "italic" }] },
        { text: " und " },
        { text: "verlinkt", marks: [{ type: "link", href: "https://myqr24.com" }] },
        { text: " werden aus denselben RichText-Marks gerendert wie in Staging." },
      ],
    },
    { runs: [{ text: "Öffentlich erreichbar (protection_mode = public)" }], list: { kind: "unordered", level: 0 } },
    { runs: [{ text: "Galerie mit zwei hochgeladenen PNG-Bildern" }], list: { kind: "unordered", level: 0 } },
    { runs: [{ text: "Dokumentliste und externer Link" }], list: { kind: "unordered", level: 0 } },
  ],
};

const BRAVO_TEXT = {
  paragraphs: [
    { heading: 2, runs: [{ text: "PIN-geschützter Testtag Bravo" }] },
    { runs: [{ text: "Der Zugang entsteht über /api/verify-pin mit dem lokalen PBKDF2-Hash aus tag_pin_credentials." }] },
  ],
};

const CHARLIE_TEXT = {
  paragraphs: [
    { heading: 2, runs: [{ text: "Testtag Charlie (Einzelbild)" }] },
    { runs: [{ text: "Dieser TAG hat einen anderen PIN als Bravo; ein PIN ist an genau eine TAG-ID gebunden." }] },
  ],
};

const BASELINE_TEXT = {
  paragraphs: [
    { heading: 2, runs: [{ text: "Lokale Testdaten" }] },
    { runs: [{ text: "Diese Ansicht kommt aus der lokalen D1-/R2-Projektion der TAG Application API." }] },
  ],
};


const BASELINE_ITEMS: ItemFixture[] = [
  {
    contentId: 1850000000000000,
    type: "image",
    title: "Lokales Testbild",
    altText: "Lokales Testbild aus der Docker-Testumgebung",
    filename: "testbild.png",
    elementId: "cel_gallery",
    visibility: "public",
    displayOrder: 0,
    rgb: [31, 81, 61],
  },
];

/**
 * Fixtures der lokalen Umgebung.
 *
 * `ab12cd` bleibt der Vertrag der bisherigen Smoke-Tests (Revision 8,
 * contentId 1850000000000000, Element `cel_gallery`). Die drei Agent-IDs decken
 * die Zugangspfade ab: `htalck1wk3` öffentlich, `7vm5m66gvt` und `h3hv59rxds`
 * mit unterschiedlichen PINs (belegt die TAG-Bindung des Hashes).
 */
export const LOCAL_TAG_FIXTURES: readonly TagFixture[] = [
  {
    base36Id: "ab12cd",
    numericId: 623187229,
    revision: 8,
    protectionMode: "public",
    accessVersion: 1,
    displayName: "Lokaler Docker-Testtag",
    presentation: "standard",
    blocks: [
      { elementId: "cel_text", type: "text", displayOrder: 10, title: "Lokale Testdaten", content: BASELINE_TEXT },
      {
        elementId: "cel_gallery",
        type: "gallery",
        displayOrder: 20,
        title: "Lokale Galerie",
        itemsMode: "dynamic",
        itemSlotIds: ["images"],
        slots: GALLERY_SLOTS,
        options: { name: "Lokale Galerie", layout: "grid" },
      },
    ],
    items: BASELINE_ITEMS,
  },
  {
    base36Id: "htalck1wk3",
    numericId: 101559956669001,
    revision: 1,
    protectionMode: "public",
    accessVersion: 1,
    displayName: "Testtag Alpha (public)",
    presentation: "standard",
    blocks: [
      {
        elementId: "cel_hero",
        type: "hero",
        displayOrder: 10,
        title: "Testtag Alpha",
        content: { paragraphs: [{ runs: [{ text: "Öffentlicher Test-TAG der lokalen Docker-Umgebung." }] }] },
      },
      { elementId: "cel_intro", type: "text", displayOrder: 20, title: "RichText", content: ALPHA_TEXT },
      {
        elementId: "cel_gallery",
        type: "gallery",
        displayOrder: 30,
        title: "Galerie (2 Bilder)",
        itemsMode: "dynamic",
        itemSlotIds: ["images"],
        slots: GALLERY_SLOTS,
        options: { layout: "grid" },
        images: [{ id: "static-icon", url: "/qr-icon-192.png", alt: "Statisches PWA-Icon" }],
      },
      {
        elementId: "cel_notice",
        type: "callout",
        displayOrder: 40,
        tone: "safety",
        title: "Sicherheitshinweis",
        content: { paragraphs: [{ runs: [{ text: "Ausschließlich synthetische Testdaten, keine echten personenbezogenen Daten." }] }] },
      },
      {
        elementId: "cel_docs",
        type: "documents",
        displayOrder: 50,
        title: "Dokumente",
        description: "Statische Dokumentverweise aus dem Element-Payload.",
        documents: [
          { id: "doc-handbuch", title: "myQR24 Handbuch", kind: "pdf", url: "https://myqr24.com/", description: "Externer Verweis" },
        ],
      },
      {
        elementId: "cel_link",
        type: "external-link",
        displayOrder: 60,
        label: "myQR24 im Web",
        url: "https://myqr24.com",
        description: "Externer Link aus dem Element.",
      },
    ],
    items: [
      {
        contentId: 1850000000000101,
        type: "image",
        title: "Alpha Karo 1",
        altText: "Kariertes Testbild in Grün",
        filename: "alpha-1.png",
        elementId: "cel_gallery",
        visibility: "public",
        displayOrder: 0,
        rgb: [24, 96, 72],
      },
      {
        contentId: 1850000000000102,
        type: "image",
        title: "Alpha Karo 2",
        altText: "Kariertes Testbild in Blau",
        filename: "alpha-2.png",
        elementId: "cel_gallery",
        visibility: "public",
        displayOrder: 1,
        rgb: [32, 64, 128],
      },
    ],
  },

  {
    base36Id: "7vm5m66gvt",
    numericId: 101559956669002,
    revision: 2,
    protectionMode: "pin_required",
    accessVersion: 1,
    displayName: "Testtag Bravo (PIN 246813)",
    presentation: "standard",
    pin: "246813",
    blocks: [
      { elementId: "cel_intro", type: "text", displayOrder: 10, title: "PIN-Zugang", content: BRAVO_TEXT },
      {
        elementId: "cel_gallery",
        type: "gallery",
        displayOrder: 20,
        visibility: "shared",
        title: "Galerie (nur nach PIN)",
        itemsMode: "dynamic",
        itemSlotIds: ["images"],
        slots: GALLERY_SLOTS,
        options: { layout: "grid" },
      },
      {
        elementId: "cel_notice",
        type: "callout",
        displayOrder: 30,
        tone: "notice",
        title: "Hinweis",
        content: { paragraphs: [{ runs: [{ text: "Dieses Element ist für den Scanner unsichtbar (visibility = shared)." }] }] },
      },
    ],
    items: [
      {
        contentId: 1850000000000103,
        type: "image",
        title: "Bravo Karo",
        altText: "Kariertes Testbild in Orange",
        filename: "bravo-1.png",
        elementId: "cel_gallery",
        visibility: "shared",
        displayOrder: 0,
        rgb: [176, 92, 24],
      },
    ],
  },
  {
    base36Id: "h3hv59rxds",
    numericId: 101559956669003,
    revision: 1,
    protectionMode: "pin_required",
    accessVersion: 1,
    displayName: "Testtag Charlie (PIN 135791)",
    presentation: "standard",
    pin: "135791",
    blocks: [
      { elementId: "cel_intro", type: "text", displayOrder: 10, title: "PIN-Zugang (zweites TAG)", content: CHARLIE_TEXT },
      {
        elementId: "cel_image",
        type: "image",
        displayOrder: 20,
        title: "Einzelbild",
        itemsMode: "dynamic",
        itemSlotIds: ["image"],
        slots: IMAGE_SLOTS,
      },
      { elementId: "cel_divider", type: "divider", displayOrder: 30, title: "Abschnitt" },
    ],
    items: [
      {
        contentId: 1850000000000104,
        type: "image",
        title: "Charlie Karo",
        altText: "Kariertes Testbild in Violett",
        filename: "charlie-1.png",
        elementId: "cel_image",
        visibility: "public",
        displayOrder: 0,
        rgb: [96, 48, 128],
      },
    ],
  },
];


/* ------------------------------------------------------------ Projektionen -- */

function buildBlock(spec: BlockSpec): Record<string, unknown> {
  const block: Record<string, unknown> = {
    type: spec.type,
    elementId: spec.elementId,
    displayOrder: spec.displayOrder,
  };
  if (spec.visibility) block.visibility = spec.visibility;
  const optional = [
    "title",
    "subtitle",
    "text",
    "description",
    "tone",
    "label",
    "url",
    "paragraphs",
    "content",
    "options",
    "slots",
    "images",
    "documents",
    "style",
    "placement",
  ] as const;
  for (const key of optional) {
    const value = spec[key];
    if (value !== undefined) block[key] = value;
  }
  return block;
}

function buildElementPayload(spec: BlockSpec): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (spec.options) payload.options = spec.options;
  if (spec.slots) payload.slots = spec.slots;
  if (spec.itemsMode) {
    payload.items = { mode: spec.itemsMode, ...(spec.itemSlotIds ? { slotIds: spec.itemSlotIds } : {}) };
  }
  if (spec.style) payload.style = spec.style;
  if (spec.placement) payload.placement = spec.placement;
  return payload;
}

/**
 * Laufzeitdokument im Publish-Format. `elements` enthält nur `dynamic`-Elemente,
 * denn nur sie erhalten eine Zeile in `tag_content_elements`; die API verlangt
 * für jede Element-Zeile eine passende Inline-Nutzlast im Dokument.
 */
function buildDocument(fixture: TagFixture): string {
  const dynamic = fixture.blocks.filter((block) => block.itemsMode === "dynamic");
  return JSON.stringify({
    schema: "myqr24-tag-content-v2",
    tagNumericId: String(fixture.numericId),
    tagId: fixture.base36Id,
    revision: fixture.revision,
    view: {
      tag: { id: fixture.base36Id, displayName: fixture.displayName, presentation: fixture.presentation },
      vault: {
        blocks: fixture.blocks.map(buildBlock),
        layout: { columns: 1, gap: "md", container: { maxWidth: "narrow" } },
      },
      enabledFeatures: ["vault"],
    },
    elements: dynamic.map((block) => ({
      elementId: block.elementId,
      elementType: block.type,
      payload: buildElementPayload(block),
    })),
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function filenameKey(filename: string): string {
  return filename.normalize("NFKC").toLowerCase();
}

function assertNotProtected(tagId: string): void {
  if (PROTECTED_TAG_IDS.includes(tagId)) {
    throw new Error(`TAG ${tagId} ist ein geschützter Publish-TAG und wird von einem Fixture nicht überschrieben.`);
  }
}

/** Entfernt alle Projektionen eines TAGs; Reihenfolge wegen der Fremdschlüssel. */
async function deleteTagRows(env: AppApiEnv, numericId: number, base36Id: string): Promise<void> {
  await env.APP_DB.batch([
    env.APP_DB.prepare("DELETE FROM tag_content_element_items WHERE tag_numeric_id = ?1").bind(numericId),
    env.APP_DB.prepare("DELETE FROM tag_content_media_variants WHERE content_id IN (SELECT content_id FROM tag_content_items WHERE owner_tag_numeric_id = ?1)").bind(numericId),
    env.APP_DB.prepare("DELETE FROM tag_content_items WHERE owner_tag_numeric_id = ?1").bind(numericId),
    env.APP_DB.prepare("DELETE FROM tag_content_elements WHERE tag_numeric_id = ?1").bind(numericId),
    env.APP_DB.prepare("DELETE FROM tag_content WHERE tag_numeric_id = ?1").bind(numericId),
    env.APP_DB.prepare("DELETE FROM tag_access_sessions WHERE tag_id = ?1").bind(base36Id),
    env.APP_DB.prepare("DELETE FROM tag_pin_throttles WHERE tag_id = ?1").bind(base36Id),
    env.APP_DB.prepare("DELETE FROM tag_pin_credentials WHERE tag_id = ?1").bind(base36Id),
    env.APP_DB.prepare("DELETE FROM tag_routing WHERE tag_id = ?1").bind(base36Id),
  ]);
}

/** Routing-Projektion für den Edge-Router (er liest `tag_routing` aus seiner D1-Bindung). */
export interface LocalRoutingProjection {
  tagId: string;
  status: string;
  targetType: string;
  externalUrl: string | null;
  protectionMode: string;
  accessVersion: number;
  contentRevision: number;
  schemaVersion: number;
}

interface RoutingRow {
  tag_id: string;
  status: string;
  target_type: string;
  external_url: string | null;
  protection_mode: string;
  access_version: number;
  content_revision: number;
  schema_version: number;
}

export async function listLocalRouting(env: AppApiEnv): Promise<LocalRoutingProjection[]> {
  const rows = await env.APP_DB.prepare(
    "SELECT tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, schema_version FROM tag_routing ORDER BY tag_id",
  ).all<RoutingRow>();
  return (rows.results ?? []).map((row) => ({
    tagId: row.tag_id,
    status: row.status,
    targetType: row.target_type,
    externalUrl: row.external_url,
    protectionMode: row.protection_mode,
    accessVersion: row.access_version,
    contentRevision: row.content_revision,
    schemaVersion: row.schema_version,
  }));
}


/* ------------------------------------------------------------------ Seed --- */

export interface LocalSeedResult {
  seeded: string[];
  routing: LocalRoutingProjection[];
}

/**
 * Schreibt alle Fixtures neu. Der Vorgang ist idempotent: Vor dem Schreiben
 * werden Routing, Content, Elemente, Items und PIN-Zustand des jeweiligen TAGs
 * entfernt. Geschützte Publish-TAGs werden nie angefasst.
 */
export async function seedLocalContent(env: AppApiEnv): Promise<LocalSeedResult> {
  const seeded: string[] = [];

  for (const fixture of LOCAL_TAG_FIXTURES) {
    assertNotProtected(fixture.base36Id);

    const contentFile = `tag-rev${fixture.revision}.json`;
    const document = buildDocument(fixture);
    const contentHash = await sha256Hex(document);
    const contentBytes = byteLength(document);
    const items = fixture.items ?? [];

    await deleteTagRows(env, fixture.numericId, fixture.base36Id);

    await env.PRIVATE_CONTENT.put(tagContentFileKey(fixture.numericId, contentFile), document, {
      httpMetadata: { contentType: "application/json" },
    });
    for (const item of items) {
      await env.PRIVATE_CONTENT.put(
        tagItemOriginalKey(fixture.numericId, item.contentId, item.filename),
        testPng(96, 96, item.rgb),
        {
          httpMetadata: {
            contentType: "image/png",
            contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(item.filename)}`,
          },
        },
      );
    }

    const statements = [
      env.APP_DB.prepare(
        "INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, schema_version, updated_at) VALUES (?1, 'active', 'internal', NULL, ?2, ?3, ?4, 1, ?5)",
      ).bind(fixture.base36Id, fixture.protectionMode, fixture.accessVersion, fixture.revision, NOW),
      env.APP_DB.prepare(
        "INSERT INTO tag_content (tag_numeric_id, tag_base36_id, content_revision, schema_version, content_file, content_sha256, content_bytes, content_type, published_at, updated_at) VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, 'application/json', ?7, ?7)",
      ).bind(fixture.numericId, fixture.base36Id, fixture.revision, contentFile, contentHash, contentBytes, NOW),
    ];

    for (const block of fixture.blocks.filter((entry) => entry.itemsMode === "dynamic")) {
      statements.push(
        env.APP_DB.prepare(
          "INSERT INTO tag_content_elements (tag_numeric_id, content_element_id, content_element_type, display_order, visibility) VALUES (?1, ?2, ?3, ?4, ?5)",
        ).bind(fixture.numericId, block.elementId, block.type, block.displayOrder, block.visibility ?? "public"),
      );
    }

    for (const item of items) {
      statements.push(
        env.APP_DB.prepare(
          "INSERT INTO tag_content_items (content_id, content_item_type, scope, owner_tag_numeric_id, owner_tag_base36_id, title, alt_text, original_filename, filename_key, status, created_at, updated_at, revoked_at) VALUES (?1, ?2, 'tag', ?3, ?4, ?5, ?6, ?7, ?8, 'ready', ?9, ?9, NULL)",
        ).bind(
          item.contentId,
          item.type,
          fixture.numericId,
          fixture.base36Id,
          item.title,
          item.altText,
          item.filename,
          filenameKey(item.filename),
          NOW,
        ),
      );
      statements.push(
        env.APP_DB.prepare(
          "INSERT INTO tag_content_element_items (tag_numeric_id, content_element_id, content_id, item_scope, filename_key, display_order, visibility) VALUES (?1, ?2, ?3, 'tag', ?4, ?5, ?6)",
        ).bind(
          fixture.numericId,
          item.elementId,
          item.contentId,
          filenameKey(item.filename),
          item.displayOrder,
          item.visibility,
        ),
      );
    }

    await env.APP_DB.batch(statements);

    if (fixture.pin) {
      const pepper = env.APP_PIN_PEPPER_S01;
      if (!pepper) throw new Error("APP_PIN_PEPPER_S01 fehlt; der lokale PIN kann nicht gesetzt werden.");
      await writePinCredential(env, fixture.base36Id, fixture.pin, pepper);
    }

    seeded.push(fixture.base36Id);
  }

  return { seeded, routing: await listLocalRouting(env) };
}

async function writePinCredential(env: AppApiEnv, tagId: string, pin: string, pepper: string): Promise<void> {
  const pinHash = await hashPin(tagId, pin, pepper);
  await env.APP_DB.prepare(
    "INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at) VALUES (?1, ?2, 1, ?3) ON CONFLICT(tag_id) DO UPDATE SET pin_hash = excluded.pin_hash, pin_version = tag_pin_credentials.pin_version + 1, updated_at = excluded.updated_at",
  ).bind(tagId, pinHash, NOW).run();
}


/* ---------------------------------------------------------------- Import --- */

const TAG_ID_PATTERN = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;
const CONTENT_ID_PATTERN = /^[1-9][0-9]{0,15}$/;

/** Fehler mit HTTP-Status für den lokalen Import-Endpunkt. */
export class LocalSeedError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "LocalSeedError";
  }
}

function isVisibility(value: unknown): value is Visibility {
  return value === "public" || value === "shared" || value === "private" || value === "ownerOnly";
}

interface MirrorItem {
  contentId: number;
  type: "image" | "document";
  title: string | null;
  altText: string | null;
  filename: string | null;
  displayOrder: number;
  createdAt: string;
  visibility: Visibility;
}

interface MirrorElement {
  id: string;
  type: string;
  displayOrder: number;
  visibility: Visibility;
  payload: Record<string, unknown>;
  items: MirrorItem[];
}

/**
 * Übernimmt `elements[]` aus einer `/content?items=true`-Antwort. Die API liefert
 * dieselbe Struktur, die der Publish in D1 und ins Dokument schreibt; damit ist
 * der Import verlustfrei, ohne die Originalquelle zu benötigen.
 */
function parseMirrorElements(value: unknown): MirrorElement[] {
  if (!Array.isArray(value)) throw new LocalSeedError(400, "content.elements ist kein Array.");

  const elements: MirrorElement[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const element = entry as Record<string, unknown>;
    if (typeof element.id !== "string" || typeof element.type !== "string") {
      throw new LocalSeedError(400, "content.elements enthält einen Eintrag ohne id/type.");
    }

    const items: MirrorItem[] = [];
    if (Array.isArray(element.items)) {
      for (const rawItem of element.items) {
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) continue;
        const item = rawItem as Record<string, unknown>;
        const contentId = typeof item.contentId === "number" ? String(item.contentId) : item.contentId;
        if (typeof contentId !== "string" || !CONTENT_ID_PATTERN.test(contentId)) continue;
        items.push({
          contentId: Number(contentId),
          type: item.type === "document" ? "document" : "image",
          title: typeof item.title === "string" ? item.title : null,
          altText: typeof item.altText === "string" ? item.altText : null,
          filename: typeof item.filename === "string" ? item.filename : null,
          displayOrder: typeof item.displayOrder === "number" && Number.isSafeInteger(item.displayOrder) ? item.displayOrder : 0,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : NOW,
          visibility: isVisibility(item.visibility) ? item.visibility : "public",
        });
      }
    }

    elements.push({
      id: element.id,
      type: element.type,
      displayOrder: typeof element.displayOrder === "number" && Number.isSafeInteger(element.displayOrder)
        ? element.displayOrder
        : elements.length,
      visibility: isVisibility(element.visibility) ? element.visibility : "public",
      payload: element.payload && typeof element.payload === "object" && !Array.isArray(element.payload)
        ? element.payload as Record<string, unknown>
        : {},
      items,
    });
  }
  return elements;
}

async function nextImportNumericId(env: AppApiEnv): Promise<number> {
  const row = await env.APP_DB.prepare(
    "SELECT MAX(tag_numeric_id) AS value FROM tag_content WHERE tag_numeric_id BETWEEN ?1 AND ?2",
  ).bind(IMPORT_NUMERIC_BASE + 1, IMPORT_NUMERIC_BASE + 9_999).first<{ value: number | null }>();
  const next = Number(row?.value ?? 0) + 1;
  const numericId = next > IMPORT_NUMERIC_BASE ? next : IMPORT_NUMERIC_BASE + 1;
  if (numericId > TAG_NUMERIC_MAX) throw new LocalSeedError(409, "Kein freier lokaler Numeric-ID-Bereich verfügbar.");
  return numericId;
}


export interface ImportTagContentInput {
  tagId?: unknown;
  revision?: unknown;
  numericId?: unknown;
  replace?: unknown;
  protectionMode?: unknown;
  accessVersion?: unknown;
  pin?: unknown;
  content?: unknown;
}

export interface ImportTagContentResult {
  status: "imported" | "skipped";
  tagId: string;
  numericId: number;
  revision: number;
  elements: number;
  items: number;
  routing: LocalRoutingProjection[];
  reason?: string;
}

/**
 * Importiert einen veröffentlichten TAG in die lokale Projektion.
 *
 * Vorhandene Stände bleiben unverändert (`replace=true` erzwingt den Import).
 * Die R2-Originale der Items werden nicht kopiert: sie liegen im
 * veröffentlichten Bucket. Items erscheinen deshalb als Metadaten, ihre Bilder
 * antworten lokal mit 404 (siehe `test/10-test-local/README.md`).
 */
export async function importTagContent(env: AppApiEnv, body: ImportTagContentInput): Promise<ImportTagContentResult> {
  const tagId = typeof body.tagId === "string" ? body.tagId : "";
  if (!TAG_ID_PATTERN.test(tagId)) throw new LocalSeedError(400, "tagId ist ungültig.");

  const revision = typeof body.revision === "number" && Number.isSafeInteger(body.revision) && body.revision >= 1
    ? body.revision
    : 0;
  if (!revision) throw new LocalSeedError(400, "revision ist ungültig.");

  const content = body.content && typeof body.content === "object" && !Array.isArray(body.content)
    ? body.content as Record<string, unknown>
    : null;
  if (!content) throw new LocalSeedError(400, "content fehlt.");
  const view = content.view && typeof content.view === "object" && !Array.isArray(content.view)
    ? content.view as Record<string, unknown>
    : null;
  if (!view) throw new LocalSeedError(400, "content.view fehlt.");
  const elements = parseMirrorElements(content.elements);

  const protectionMode: ProtectionMode = body.protectionMode === "pin_required" ? "pin_required" : "public";
  const accessVersion = typeof body.accessVersion === "number" && Number.isSafeInteger(body.accessVersion) && body.accessVersion >= 1
    ? body.accessVersion
    : 1;
  const pin = typeof body.pin === "string" ? body.pin : undefined;
  const replace = body.replace === true;

  const existing = await env.APP_DB.prepare(
    "SELECT tag_numeric_id, content_revision FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1",
  ).bind(tagId).first<{ tag_numeric_id: number; content_revision: number }>();

  if (existing && !replace) {
    return {
      status: "skipped",
      tagId,
      numericId: existing.tag_numeric_id,
      revision: existing.content_revision,
      elements: 0,
      items: 0,
      routing: await listLocalRouting(env),
      reason: "lokal vorhandener Stand bleibt erhalten (replace=true erzwingt den Import)",
    };
  }

  const requestedNumeric = typeof body.numericId === "number"
    && Number.isSafeInteger(body.numericId) && body.numericId >= 1 && body.numericId <= TAG_NUMERIC_MAX
    ? body.numericId
    : null;
  const numericId = existing?.tag_numeric_id ?? requestedNumeric ?? await nextImportNumericId(env);

  const contentFile = `tag-rev${revision}.json`;
  const document = JSON.stringify({
    schema: "myqr24-tag-content-v2",
    tagNumericId: String(numericId),
    tagId,
    revision,
    view,
    elements: elements.map((element) => ({
      elementId: element.id,
      elementType: element.type,
      payload: element.payload,
    })),
  });
  const contentHash = await sha256Hex(document);
  const contentBytes = byteLength(document);

  await deleteTagRows(env, numericId, tagId);
  await env.PRIVATE_CONTENT.put(tagContentFileKey(numericId, contentFile), document, {
    httpMetadata: { contentType: "application/json" },
  });

  const statements = [
    env.APP_DB.prepare(
      "INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, schema_version, updated_at) VALUES (?1, 'active', 'internal', NULL, ?2, ?3, ?4, 1, ?5)",
    ).bind(tagId, protectionMode, accessVersion, revision, NOW),
    env.APP_DB.prepare(
      "INSERT INTO tag_content (tag_numeric_id, tag_base36_id, content_revision, schema_version, content_file, content_sha256, content_bytes, content_type, published_at, updated_at) VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, 'application/json', ?7, ?7)",
    ).bind(numericId, tagId, revision, contentFile, contentHash, contentBytes, NOW),
  ];

  let itemCount = 0;
  for (const element of elements) {
    statements.push(
      env.APP_DB.prepare(
        "INSERT INTO tag_content_elements (tag_numeric_id, content_element_id, content_element_type, display_order, visibility) VALUES (?1, ?2, ?3, ?4, ?5)",
      ).bind(numericId, element.id, element.type, element.displayOrder, element.visibility),
    );
    for (const item of element.items) {
      statements.push(
        env.APP_DB.prepare(
          "INSERT INTO tag_content_items (content_id, content_item_type, scope, owner_tag_numeric_id, owner_tag_base36_id, title, alt_text, original_filename, filename_key, status, created_at, updated_at, revoked_at) VALUES (?1, ?2, 'tag', ?3, ?4, ?5, ?6, ?7, ?8, 'ready', ?9, ?9, NULL)",
        ).bind(
          item.contentId,
          item.type,
          numericId,
          tagId,
          item.title,
          item.altText,
          item.filename,
          item.filename ? filenameKey(item.filename) : null,
          item.createdAt,
        ),
      );
      statements.push(
        env.APP_DB.prepare(
          "INSERT INTO tag_content_element_items (tag_numeric_id, content_element_id, content_id, item_scope, filename_key, display_order, visibility) VALUES (?1, ?2, ?3, 'tag', ?4, ?5, ?6)",
        ).bind(
          numericId,
          element.id,
          item.contentId,
          item.filename ? filenameKey(item.filename) : null,
          item.displayOrder,
          item.visibility,
        ),
      );
      itemCount += 1;
    }
  }

  await env.APP_DB.batch(statements);

  if (pin) {
    const pepper = env.APP_PIN_PEPPER_S01;
    if (!pepper) throw new LocalSeedError(503, "APP_PIN_PEPPER_S01 fehlt; der PIN wurde nicht gespeichert.");
    await writePinCredential(env, tagId, pin, pepper);
  }

  return {
    status: "imported",
    tagId,
    numericId,
    revision,
    elements: elements.length,
    items: itemCount,
    routing: await listLocalRouting(env),
  };
}

