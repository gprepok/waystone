/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Python server listens on this port in dev mode (`pnpm dev:server`).
const DEV_SERVER_PORT = 47800;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // Keep the page's Host: the API takes changes only from a page whose origin matches it.
      "/api": { target: `http://127.0.0.1:${DEV_SERVER_PORT}`, changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
    // Lists each chunk's static imports, for the bundle budget check (scripts/check-bundle.mjs).
    manifest: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test-setup.ts"],
    // The UI tests click through whole flows (a fight, a session's wrap-up); under a full, parallel
    // run they can take longer than the 5 s default.
    testTimeout: 15_000,
  },
});
