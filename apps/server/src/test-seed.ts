import { simulateGlyph } from "@sometimes/fixtures";
import type { Db } from "./db";
import { fragments } from "./db/schema";

const WORDS = ["困", "降温", "月亮", "冷", "加班", "热汤", "围巾", "早睡", "晚霞", "猫"];
const SENTENCES = [
  "下班路上看见月亮，忽然原谅了今天。",
  "给路过的猫起名叫周五。",
  "热汤喝完，窗外开始下雪。",
  "今天把围巾借给了同事。",
];

/** Insert ~48 reviewed fragments from three sites so an edition has enough to bind. */
export async function seedEdition(db: Db, date: string, prefix = "") {
  const at = new Date(`${date}T03:00:00Z`);
  const rows = [];
  for (let i = 0; i < 36; i++)
    rows.push({
      id: `${prefix}w${i}`,
      type: "word" as const,
      text: WORDS[i % WORDS.length]!,
      deviceId: `dev${i % 13}`,
      siteId: `s${i % 3}`,
    });
  for (let i = 0; i < 8; i++)
    rows.push({
      id: `${prefix}s${i}`,
      type: "sentence" as const,
      text: SENTENCES[i % 4]!,
      deviceId: `dev${i + 20}`,
      siteId: "s1",
    });
  for (let i = 0; i < 4; i++)
    rows.push({
      id: `${prefix}h${i}`,
      type: "handwriting" as const,
      text: "",
      cells: [{ strokes: simulateGlyph("困", `h${i}`), durationMs: 900, ocrChar: null, confidence: 0 }],
      deviceId: `dev${i + 40}`,
      siteId: "s2",
    });
  await db
    .insert(fragments)
    .values(rows.map((r) => ({ ...r, editionDate: date, moderation: "pass" as const, receivedAt: at })));
}
