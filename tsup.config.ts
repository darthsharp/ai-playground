import { defineConfig } from "tsup";

export default defineConfig({
  entry: { "mcp/main": "src/mcp/main.ts", "cli/main": "src/cli/main.ts" },
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
});
