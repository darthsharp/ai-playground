import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, DEFAULT_CONFIG } from "../../src/storage/config";
import { configFile } from "../../src/storage/paths";

describe("config", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cfg-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("returns defaults when config.json is missing", async () => {
    const cfg = await loadConfig(repo);
    expect(cfg).toEqual(DEFAULT_CONFIG);
    expect(cfg.autoPromote).toBe(false);
  });

  it("merges user overrides over defaults", async () => {
    const file = configFile(repo);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ autoPromote: true }), "utf8");
    const cfg = await loadConfig(repo);
    expect(cfg.autoPromote).toBe(true);
    expect(cfg.judge).toEqual(DEFAULT_CONFIG.judge);
  });
});
