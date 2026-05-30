import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeEntry, readEntry, listEntries } from "../../src/storage/markdownStore";
import type { MarkdownEntry } from "../../src/types";

describe("markdownStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "mdstore-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("writes then reads an entry, creating parent dirs", async () => {
    const file = path.join(dir, "knowledge-base", "rule.md");
    const entry: MarkdownEntry = { frontmatter: { id: "k1", title: "R" }, body: "Body" };
    await writeEntry(file, entry);
    const read = await readEntry(file);
    expect(read.frontmatter).toEqual({ id: "k1", title: "R" });
    expect(read.body).toBe("Body");
  });

  it("lists .md files recursively, skipping non-md", async () => {
    await writeEntry(path.join(dir, "a.md"), { frontmatter: {}, body: "a" });
    await writeEntry(path.join(dir, "nested", "b.md"), { frontmatter: {}, body: "b" });
    await fs.writeFile(path.join(dir, "c.txt"), "ignore", "utf8");
    const files = await listEntries(dir);
    expect(files.sort()).toEqual([
      path.join(dir, "a.md"),
      path.join(dir, "nested", "b.md"),
    ]);
  });

  it("returns [] when listing a missing directory", async () => {
    const files = await listEntries(path.join(dir, "does-not-exist"));
    expect(files).toEqual([]);
  });
});
