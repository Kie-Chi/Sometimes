import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const editionState = pgEnum("edition_state", ["pending", "live", "binding", "published"]);
export const compositionSource = pgEnum("composition_source", ["agent", "preset", "closed"]);
export const fragmentType = pgEnum("fragment_type", ["word", "sentence", "handwriting"]);
export const moderationState = pgEnum("moderation_state", ["pending", "pass", "reject"]);
export const siteStatus = pgEnum("site_status", ["active", "revoked"]);
export const reportStatus = pgEnum("report_status", ["open", "closed"]);

/** One row per edition of the single public space (02 §4). */
export const editions = pgTable("editions", {
  date: text("date").primaryKey(),
  no: integer("no").notNull(),
  state: editionState("state").notNull().default("pending"),
  sunriseAt: ts("sunrise_at").notNull(),
  sunsetAt: ts("sunset_at").notNull(),
  hardDeadlineAt: ts("hard_deadline_at").notNull(),
  revision: integer("revision").notNull().default(0),
  seed: text("seed").notNull(),
  questionText: text("question_text"),
  specPath: text("spec_path"),
  compositionSource: compositionSource("composition_source"),
  publishedAt: ts("published_at"),
  /** Latest live leaf image (storage key) and the fragment count it shows. */
  livePng: text("live_png"),
  liveCount: integer("live_count"),
});

export const sites = pgTable("sites", {
  id: text("id").primaryKey(),
  keyPublic: text("key_public").notNull().unique(),
  name: text("name").notNull(),
  allowedOrigins: text("allowed_origins").array().notNull().default(sql`'{}'::text[]`),
  showName: boolean("show_name").notNull().default(false),
  status: siteStatus("status").notNull().default("active"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** One handwriting cell: `strokes@1` data plus the OCR label (null when unrecognized, BR-5). */
export type Cell = { strokes: number[][]; durationMs: number; ocrChar: string | null; confidence: number };

export const fragments = pgTable(
  "fragments",
  {
    id: text("id").primaryKey(),
    editionDate: text("edition_date").notNull(),
    type: fragmentType("type").notNull(),
    /** Word or sentence; for handwriting the recognized characters joined (unknown cells omitted). */
    text: text("text").notNull().default(""),
    cells: jsonb("cells").$type<Cell[]>(),
    deviceId: text("device_id").notNull(),
    siteId: text("site_id").notNull(),
    moderation: moderationState("moderation").notNull().default("pending"),
    receivedAt: ts("received_at").notNull(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("fragments_edition_idx").on(t.editionDate, t.moderation),
    index("fragments_device_idx").on(t.editionDate, t.deviceId),
    // BR-8: the same device sending the same word to one edition counts once.
    uniqueIndex("fragments_word_once")
      .on(t.editionDate, t.deviceId, t.text)
      .where(sql`${t.type} = 'word' and ${t.deletedAt} is null`),
  ],
);

/** Where each fragment ended up on a published revision ("find it", FR-RC-1). */
export const placements = pgTable(
  "placements",
  {
    editionDate: text("edition_date").notNull(),
    revision: integer("revision").notNull(),
    fragmentId: text("fragment_id").notNull(),
    layerId: text("layer_id").notNull(),
    bbox: integer("bbox").array().notNull(),
  },
  (t) => [primaryKey({ columns: [t.editionDate, t.revision, t.fragmentId, t.layerId] })],
);

export const compositions = pgTable("compositions", {
  id: serial("id").primaryKey(),
  editionDate: text("edition_date").notNull(),
  revision: integer("revision").notNull(),
  doc: jsonb("doc").notNull(),
  lint: jsonb("lint"),
  fingerprint: jsonb("fingerprint"),
  chosen: boolean("chosen").notNull().default(false),
  at: ts("at").notNull().defaultNow(),
});

export const bindingRuns = pgTable("binding_runs", {
  id: serial("id").primaryKey(),
  editionDate: text("edition_date").notNull(),
  step: text("step").notNull(),
  status: text("status").notNull(),
  input: jsonb("input"),
  output: jsonb("output"),
  model: text("model"),
  tokens: integer("tokens"),
  at: ts("at").notNull().defaultNow(),
});

export const reports = pgTable("reports", {
  id: text("id").primaryKey(),
  editionDate: text("edition_date").notNull(),
  layer: text("layer"),
  fragmentId: text("fragment_id"),
  reason: text("reason").notNull(),
  deviceId: text("device_id"),
  status: reportStatus("status").notNull().default("open"),
  at: ts("at").notNull().defaultNow(),
});

/** Rate-limit counters (rate-limiter-flexible's Drizzle store). */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  points: integer("points").notNull().default(0),
  expire: ts("expire"),
});

export const opsActions = pgTable("ops_actions", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  target: jsonb("target").notNull(),
  note: text("note"),
  at: ts("at").notNull().defaultNow(),
});
