import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { collectDocs } from "../../src/memory/docs";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("collectDocs resilience", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "docsres-"));
    await writeEntry(path.join(kbDir(repo), "good.md"), {
      frontmatter: { id: "k1", title: "Caching" },
      body: "enable prompt caching",
    });
    // a corrupt markdown file with invalid YAML frontmatter
    await fs.writeFile(
      path.join(kbDir(repo), "bad.md"),
      "---\n:::not valid yaml:::\n  - [unclosed\n---\nbody",
      "utf8",
    );
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("collectDocs skips the corrupt entry and still returns the valid one", async () => {
    const docs = await collectDocs(repo);
    expect(docs.map((d) => d.id)).toEqual(["k1"]);
  });

  it("search still works despite a corrupt KB file", async () => {
    const hits = await new MemoryService(repo).search("caching");
    expect(hits[0]?.id).toBe("k1");
  });
});
