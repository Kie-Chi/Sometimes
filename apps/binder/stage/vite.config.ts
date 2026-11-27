import { defineConfig } from "vite";

/** The binder's stage page, built once (pnpm --filter @sometimes/binder build) and loaded from dist. */
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  logLevel: "warn",
  build: { outDir: "dist", emptyOutDir: true },
});
