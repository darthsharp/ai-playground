import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    "mcp/main": "src/mcp/main.ts",
    "cli/main": "src/cli/main.ts",
    "hooks/sessionStart": "src/hooks/sessionStart.ts",
    "hooks/userPromptSubmit": "src/hooks/userPromptSubmit.ts",
    "hooks/preToolUse": "src/hooks/preToolUse.ts",
    "hooks/stop": "src/hooks/stop.ts",
    "hooks/postToolUse": "src/hooks/postToolUse.ts",
  },
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
});
