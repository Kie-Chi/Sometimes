import { defineConfig } from "@playwright/test";

const PORT = 5181;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Use the installed Chrome; no browser download needed.
    channel: "chrome",
    viewport: { width: 900, height: 1500 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: `vite --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/render.html`,
    reuseExistingServer: true,
  },
});
