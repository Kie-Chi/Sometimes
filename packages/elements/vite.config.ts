import { resolve } from "node:path";
import { defineConfig } from "vite";

/** Single ES module for embedding (FR-EM-1): <script type="module" src=".../sometimes.js">. */
export default defineConfig({
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "sometimes.js",
    },
    target: "es2022",
    minify: true,
    rolldownOptions: { output: { minify: true } },
  },
});
