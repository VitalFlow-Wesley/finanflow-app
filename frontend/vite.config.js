import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Gera /version.json com o commit publicado (a Vercel informa VERCEL_GIT_COMMIT_SHA). Arquivo à parte: não pesa no pacote inicial.
const versionFile = {
  name: "finanflow-version",
  generateBundle() {
    const commit = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || null;
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ commit, builtAt: new Date().toISOString() }) });
  },
};

export default defineConfig({
  plugins: [react(), versionFile],
  server: {
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
