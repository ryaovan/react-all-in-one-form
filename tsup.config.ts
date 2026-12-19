import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    visualizer: "src/visualizer/index.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ["react", "react/jsx-runtime", "zod", "@xyflow/react", "@dagrejs/dagre"],
});
