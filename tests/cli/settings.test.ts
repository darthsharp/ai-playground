import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { patchSettings } from "../../src/cli/settings";

async function readJson(p: string) {
  return JSON.parse(await fs.readFile(p, "utf8"));
}

describe("patchSettings", () => {
  let repo: string;
  let file: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "set-"));
    file = path.join(repo, ".claude", "settings.json");
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("registers the MCP server and all five hook events", async () => {
    await patchSettings(repo);
    const cfg = await readJson(file);
    expect(cfg.mcpServers["claude-memory"].command).toBeDefined();
    for (const evt of ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"]) {
      expect(cfg.hooks[evt]).toBeDefined();
    }
  });

  it("preserves unrelated existing settings and is idempotent", async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ env: { FOO: "bar" }, hooks: {} }), "utf8");
    await patchSettings(repo);
    await patchSettings(repo);
    const cfg = await readJson(file);
    expect(cfg.env.FOO).toBe("bar");
    // idempotent: SessionStart has exactly one claude-memory hook entry
    const entries = JSON.stringify(cfg.hooks.SessionStart);
    expect(entries.match(/claude-memory/g)?.length).toBe(1);
  });

  it("keeps a user's unrelated SessionStart hook even if it mentions claude-memory elsewhere", async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const userHook = {
      matcher: "claude-memory-tool",
      hooks: [{ type: "command", command: "node my-own-hook.js" }],
    };
    await fs.writeFile(file, JSON.stringify({ hooks: { SessionStart: [userHook] } }), "utf8");
    await patchSettings(repo);
    const cfg = await readJson(file);
    // user hook survives (matched by matcher), plus our entry is appended
    expect(cfg.hooks.SessionStart).toContainEqual(userHook);
    expect(cfg.hooks.SessionStart.length).toBe(2);
  });
});
