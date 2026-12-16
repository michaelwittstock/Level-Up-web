import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
// One self-contained page for trying the panel without installing it: npm run demo
export default defineConfig({ plugins: [react(), viteSingleFile()], publicDir: false, build: { outDir: "demo-dist", rollupOptions: { input: "demo.html" } } });
