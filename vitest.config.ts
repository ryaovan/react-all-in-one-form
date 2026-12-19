import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // .claude/ holds Claude Code worktrees: full copies of the repo with their own
    // node_modules. Their tests would run twice and share one DOM without cleanup.
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
});
