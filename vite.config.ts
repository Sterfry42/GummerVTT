import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: {
    rollupOptions: { output: { inlineDynamicImports: true } },
    assetsInlineLimit: 1000000,
    chunkSizeWarningLimit: 1800,
  },
});
