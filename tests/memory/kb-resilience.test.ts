import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("KB scan resilience", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "kbres-"));
    svc = new MemoryService(repo);
    // one valid hard rule
    await writeEntry(path.join(kbDir(repo), "good.md"), {
      frontmatter: {
        id: "h1", title: "No rm -rf root", enforcement: "hard",
        match: { tool: "Bash", pattern: "rm\\s+-rf\\s+/" },
      },
      body: "Never delete the root.",
    });
    // one corrupt markdown file (invalid YAML frontmatter)
    await fs.writeFile(
      path.join(kbDir(repo), "bad.md"),
      "---\n:::not valid yaml:::\n  - [unclosed\n---\nbody",
      "utf8",
    );
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("bootstrap skips the corrupt entry and still returns the valid hard rule", async () => {
    const boot = await svc.bootstrap();
    expect(boot.directive).toMatch(/MANDATORY/);
    expect(boot.hardRules.map((r) => r.id)).toContain("h1");
  });

  it("listHardRules skips the corrupt entry", async () => {
    const rules = await svc.listHardRules();
    expect(rules.map((r) => r.id)).toEqual(["h1"]);
  });

  it("check still enforces the valid rule despite the corrupt file", async () => {
    const verdict = await svc.check("Bash", { command: "rm -rf /" });
    expect(verdict.allow).toBe(false);
    expect(verdict.ruleId).toBe("h1");
  });
});
