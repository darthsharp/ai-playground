import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { init, doctor, review } from "../../src/cli/commands";
import { appendJsonl } from "../../src/storage/jsonlStore";
import { nominationsFile } from "../../src/storage/paths";

async function exists(p: string): Promise<boolean> {
  try { await fs.stat(p); return true; } catch { return false; }
}

describe("commands", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cmd-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("init scaffolds, patches CLAUDE.md and settings.json", async () => {
    await init(repo);
    expect(await exists(path.join(repo, ".claude-memory", "config.json"))).toBe(true);
    expect(await exists(path.join(repo, "CLAUDE.md"))).toBe(true);
    expect(await exists(path.join(repo, ".claude", "settings.json"))).toBe(true);
  });

  it("doctor reports ok=true after init and ok=false before", async () => {
    expect((await doctor(repo)).ok).toBe(false);
    await init(repo);
    const report = await doctor(repo);
    expect(report.ok).toBe(true);
    expect(report.checks.find((c) => c.name === "structure")?.ok).toBe(true);
  });

  it("review lists proposed nominations", async () => {
    await init(repo);
    await appendJsonl(nominationsFile(repo), {
      id: "n1", status: "proposed", type: "pattern", content: "Use X", created: "t", updated: "t",
    });
    const proposed = await review(repo);
    expect(proposed.map((n) => n.id)).toEqual(["n1"]);
  });
});
