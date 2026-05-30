import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runPostToolUse } from "../../src/hooks/postToolUse";
import { MemoryService } from "../../src/memory/service";

describe("runPostToolUse", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "post-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("nominates a failure candidate when the tool response has an error", async () => {
    const out = await runPostToolUse(svc, "Bash", { error: "command not found" });
    expect(out.nominated).toBe(true);
    const noms = await svc.listNominations("nominated");
    expect(noms[0].type).toBe("failure");
    expect(noms[0].content).toMatch(/command not found/);
  });

  it("does not nominate on a successful response", async () => {
    const out = await runPostToolUse(svc, "Bash", { stdout: "ok" });
    expect(out.nominated).toBe(false);
    expect(await svc.listNominations()).toEqual([]);
  });
});
