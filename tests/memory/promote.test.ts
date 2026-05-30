import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("MemoryService.promote", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "prom-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates a KB entry and marks the nomination promoted", async () => {
    const id = await svc.nominate({ type: "pattern", content: "Pin dependency versions in lockfiles" });
    const result = await svc.promote(id);
    expect(result.promoted).toBe(true);
    const entry = await svc.get(id);
    expect(entry?.body).toMatch(/Pin dependency versions/);
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("promoted");
  });

  it("refuses to promote a near-duplicate of an existing KB entry", async () => {
    await writeEntry(path.join(kbDir(repo), "existing.md"), {
      frontmatter: { id: "k-exist", title: "Caching", enforcement: "soft" },
      body: "enable prompt caching",
    });
    const id = await svc.nominate({ type: "pattern", content: "Caching: enable prompt caching" });
    const result = await svc.promote(id);
    expect(result.promoted).toBe(false);
    expect(result.duplicateOf).toBe("k-exist");
  });

  it("is idempotent: re-promoting an already-promoted nomination returns success without a self-duplicate", async () => {
    const id = await svc.nominate({ type: "pattern", content: "Pin dependency versions in lockfiles" });
    const first = await svc.promote(id);
    expect(first.promoted).toBe(true);

    const second = await svc.promote(id);
    expect(second.promoted).toBe(true);
    expect(second.duplicateOf).toBeUndefined();
    expect(second.path).toMatch(new RegExp(`${id}\\.md$`));

    // still exactly one promoted record, no duplicate KB churn
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("promoted");
  });
});
