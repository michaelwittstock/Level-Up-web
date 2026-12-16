import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Chrome loads the built dist/ folder: the side panel, the "blocked" page and the background worker.
const at = (p: string) => resolve(__dirname, p);
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist", emptyOutDir: true, target: "chrome120",
    rollupOptions: {
      input: { sidepanel: at("sidepanel.html"), blocked: at("blocked.html"), background: at("src/background.ts") },
      output: { entryFileNames: (c) => (c.name === "background" ? "background.js" : "assets/[name]-[hash].js") },
    },
  },
});
