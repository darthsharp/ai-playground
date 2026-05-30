import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { readJsonl } from "../../src/storage/jsonlStore";
import { kbDir, auditFile } from "../../src/storage/paths";

describe("MemoryService.check", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "check-"));
    svc = new MemoryService(repo);
    await writeEntry(path.join(kbDir(repo), "norm.md"), {
      frontmatter: {
        id: "h1", title: "No rm -rf root", enforcement: "hard",
        match: { tool: "Bash", pattern: "rm\\s+-rf\\s+/" },
      },
      body: "Never delete the filesystem root.",
    });
    await writeEntry(path.join(kbDir(repo), "soft.md"), {
      frontmatter: { id: "s1", title: "Prefer tests", enforcement: "soft" },
      body: "Write tests first.",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("denies a hard-rule violation and audits the verdict", async () => {
    const verdict = await svc.check("Bash", { command: "rm -rf /" });
    expect(verdict.allow).toBe(false);
    expect(verdict.ruleId).toBe("h1");
    expect(verdict.reason).toMatch(/No rm -rf root/);

    const ym = new Date().toISOString().slice(0, 7);
    const audits = await readJsonl<{ kind: string; data: any }>(auditFile(repo, ym));
    expect(audits.some((a) => a.kind === "verdict" && a.data.allow === false)).toBe(true);
  });

  it("allows actions that match no hard rule", async () => {
    const verdict = await svc.check("Bash", { command: "ls -la" });
    expect(verdict.allow).toBe(true);
  });

  it("ignores soft rules for enforcement", async () => {
    const verdict = await svc.check("Edit", { file: "x" });
    expect(verdict.allow).toBe(true);
  });
});
