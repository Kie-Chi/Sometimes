import { resolve } from "node:path";
import { SKILL_DIR } from "@sometimes/presets/node";
import { z } from "zod";

const ROOT = resolve(import.meta.dirname, "../../..");

const Env = z.object({
  DATABASE_URL: z.string().default("postgres://sometimes:sometimes@127.0.0.1:5433/sometimes"),
  PORT: z.coerce.number().int().default(8787),
  /** Root directory of the local object store (stand-in for S3 until Q6 is settled). */
  STORAGE_DIR: z.string().default(resolve(ROOT, "out/storage")),
  /** Public URL prefix under which stored objects are served. */
  CDN_BASE: z.string().default("/cdn"),
  /** Binding work directory (artifacts and recent fingerprints for L7). */
  WORK_DIR: z.string().default(resolve(ROOT, "out/binding")),
  /** "fake" binds with the scripted editor; otherwise SOMETIMES_LLM_API (chat, responses, anthropic, pi). */
  SOMETIMES_LLM_API: z.string().default("fake"),
  /** Origin of the server's own site page (allowed for its submissions). */
  PUBLIC_ORIGIN: z.string().default("http://localhost:8787"),
  HOME_SITE_KEY: z.string().default("pk_home"),
  /** Layout skill directory: SKILL.md (the editor's style guide) and presets/*.json (fallback pool, examples). */
  LAYOUT_SKILL_DIR: z.string().default(SKILL_DIR),
  ELEMENTS_JS: z.string().default(resolve(ROOT, "packages/elements/dist/sometimes.js")),
  LOG_LEVEL: z.string().default("info"),
  /** Local blocked-word list, one entry per line (mint-filter). */
  MODERATION_WORDS_FILE: z.string().optional(),
});

export type Config = z.infer<typeof Env>;

/** Load the repository .env (model credentials) without overriding the shell. */
export function loadDotEnv() {
  try {
    process.loadEnvFile(resolve(ROOT, ".env"));
  } catch {}
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return Env.parse(env);
}
