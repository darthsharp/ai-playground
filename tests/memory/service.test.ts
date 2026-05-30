import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { readJsonl } from "../../src/storage/jsonlStore";
import { kbDir, sessionFile } from "../../src/storage/paths";
import { readEntry } from "../../src/storage/markdownStore";

describe("MemoryService", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "svc-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("bootstrap returns the directive and only hard rules", async () => {
    await writeEntry(path.join(kbDir(repo), "hard.md"), {
      frontmatter: { id: "h1", title: "Hard", enforcement: "hard" }, body: "do it",
    });
    await writeEntry(path.join(kbDir(repo), "soft.md"), {
      frontmatter: { id: "s1", title: "Soft", enforcement: "soft" }, body: "maybe",
    });
    const boot = await svc.bootstrap();
    expect(boot.directive).toMatch(/memory_bootstrap/);
    expect(boot.hardRules.map((r) => r.id)).toEqual(["h1"]);
  });

  it("search returns granular hits", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching strategy" }, body: "use prompt caching",
    });
    const hits = await svc.search("caching");
    expect(hits[0].id).toBe("k1");
  });

  it("get returns the full entry by id, or null", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "T" }, body: "full body",
    });
    const entry = await svc.get("k1");
    expect(entry?.body).toBe("full body");
    expect(await svc.get("missing")).toBeNull();
  });

  it("sessionUpdate writes a session markdown file", async () => {
    await svc.sessionUpdate("main", { focus: "ship plan 2", tasks: ["t1"], openQuestions: ["q1"] });
    const entry = await readEntry(sessionFile(repo, "main"));
    expect(entry.body).toMatch(/ship plan 2/);
    expect(entry.body).toMatch(/t1/);
    expect(entry.body).toMatch(/q1/);
  });

  it("dailyAppend and audit append jsonl records", async () => {
    await svc.dailyAppend({ kind: "handoff", text: "done for today" });
    await svc.audit({ kind: "verdict", data: { allow: true } });
    const audits = await readJsonl(path.join(repo, ".claude-memory", "audit",
      `${new Date().toISOString().slice(0, 7)}.jsonl`));
    expect(audits.length).toBe(1);
  });
});
