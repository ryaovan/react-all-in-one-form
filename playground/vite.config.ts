import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const src = (p: string) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));

// Import the package by name, resolved to source, so the playground uses the public API.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) },
      { find: /^react-all-in-one-form\/visualizer$/, replacement: src("visualizer/index.ts") },
      { find: /^react-all-in-one-form$/, replacement: src("index.ts") },
    ],
  },
  server: { port: 5173 },
});
