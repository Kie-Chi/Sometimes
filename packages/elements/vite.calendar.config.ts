import { resolve } from "node:path";
import { defineConfig } from "vite";

/** The server site's calendar shell: self-contained (includes the page and submit elements), built after sometimes.js. */
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/calendar.ts"),
      formats: ["es"],
      fileName: () => "calendar.js",
    },
    target: "es2022",
    minify: true,
    rolldownOptions: { output: { minify: true } },
  },
});
