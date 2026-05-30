import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaffold } from "../../src/cli/scaffold";

async function exists(p: string): Promise<boolean> {
  try { await fs.stat(p); return true; } catch { return false; }
}

describe("scaffold", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "scaffold-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates the layer directories and config/attributes files", async () => {
    await scaffold(repo);
    const m = path.join(repo, ".claude-memory");
    expect(await exists(path.join(m, "knowledge-base"))).toBe(true);
    expect(await exists(path.join(m, "agents"))).toBe(true);
    expect(await exists(path.join(m, "sessions"))).toBe(true);
    expect(await exists(path.join(m, "daily"))).toBe(true);
    expect(await exists(path.join(m, "nominations"))).toBe(true);
    expect(await exists(path.join(m, "audit"))).toBe(true);
    expect(await exists(path.join(m, "config.json"))).toBe(true);

    const attrs = await fs.readFile(path.join(m, ".gitattributes"), "utf8");
    expect(attrs).toMatch(/\*\.jsonl merge=union/);
    const ignore = await fs.readFile(path.join(m, ".gitignore"), "utf8");
    expect(ignore).toMatch(/index\//);
  });

  it("is idempotent and does not clobber an existing config", async () => {
    await scaffold(repo);
    const cfg = path.join(repo, ".claude-memory", "config.json");
    await fs.writeFile(cfg, JSON.stringify({ autoPromote: true }), "utf8");
    await scaffold(repo);
    expect(JSON.parse(await fs.readFile(cfg, "utf8")).autoPromote).toBe(true);
  });
});
