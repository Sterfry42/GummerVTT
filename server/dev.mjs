import { createServer } from "vite";
import { server } from "./index.mjs";
const app = await server();
const url = await app.listen({ host: "127.0.0.1", port: 0 });
const vite = await createServer({
  server: {
    host: "127.0.0.1",
    watch: { ignored: ["**/data/**", "**/*.sqlite*"] },
    proxy: {
      "/api": { target: url, changeOrigin: false },
      "/live": { target: url, ws: true },
    },
    fs: {
      deny: [
        "**/.env*",
        "**/*.{crt,pem}",
        "**/.git/**",
        "**/data/**",
        "**/*.sqlite*",
      ],
    },
  },
});
await vite.listen();
vite.printUrls();
