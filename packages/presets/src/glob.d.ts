// The part of Vite's import.meta.glob used by bundled.ts, without depending on vite.
interface ImportMeta {
  glob(pattern: string, opts: { eager: true; import: "default"; query?: "?raw" }): Record<string, unknown>;
}
