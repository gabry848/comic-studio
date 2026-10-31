import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = `http://127.0.0.1:${process.env.WEB_PORT ?? 3838}`;

export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WEB_CLIENT_PORT ?? 5180),
    strictPort: true,
    proxy: {
      "/api/": {
        target: api,
        changeOrigin: false,
        // quando tsx watch riavvia il server, il proxy lascerebbe aperto il flusso
        // SSE verso il browser senza più eventi: lo si chiude, così si ricollega
        configure: (proxy) =>
          proxy.on("proxyRes", (proxyRes, _req, res) => {
            proxyRes.on("close", () => {
              if (!res.writableEnded) res.destroy();
            });
          }),
      },
    },
  },
});
