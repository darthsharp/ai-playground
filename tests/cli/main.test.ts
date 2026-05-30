import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../../src/cli/main";

describe("cli run", () => {
  let repo: string;
  let logs: string[];

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "main-"));
    logs = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.join(" ")); });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("runs init against --repo and reports success", async () => {
    const code = await run(["init", "--repo", repo]);
    expect(code).toBe(0);
    expect(await fs.stat(path.join(repo, ".claude-memory"))).toBeDefined();
  });

  it("returns non-zero for an unknown command", async () => {
    const code = await run(["frobnicate", "--repo", repo]);
    expect(code).toBe(1);
  });

  it("doctor prints a checklist and returns 0 after init", async () => {
    await run(["init", "--repo", repo]);
    logs.length = 0;
    const code = await run(["doctor", "--repo", repo]);
    expect(code).toBe(0);
    expect(logs.join("\n")).toMatch(/structure/);
  });
});
