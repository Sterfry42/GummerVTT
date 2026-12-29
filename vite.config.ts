import { realpathSync } from "node:fs";
import { defineConfig } from "vite";
export default defineConfig({
  // Resolve Windows path casing once so a package cannot register under two module URLs.
  root: realpathSync.native(process.cwd()),
  base: "./",
  build: {
    rollupOptions: { output: { inlineDynamicImports: true } },
    assetsInlineLimit: 1000000,
    chunkSizeWarningLimit: 1800,
  },
});
