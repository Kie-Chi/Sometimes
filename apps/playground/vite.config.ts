import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        render: resolve(import.meta.dirname, "render.html"),
        bind: resolve(import.meta.dirname, "bind.html"),
      },
    },
  },
});
