import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { collectDocs } from "../../src/memory/docs";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir, agentDir, sessionFile } from "../../src/storage/paths";

describe("collectDocs", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "docs-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("collects KB, agent and session entries with id/title/layer", async () => {
    await writeEntry(path.join(kbDir(repo), "rule.md"), {
      frontmatter: { id: "k1", title: "KB Rule" }, body: "kb body",
    });
    await writeEntry(path.join(agentDir(repo, "judge"), "note.md"), {
      frontmatter: { id: "a1", title: "Agent Note" }, body: "agent body",
    });
    await writeEntry(sessionFile(repo, "main"), {
      frontmatter: { title: "Session main" }, body: "session body",
    });

    const docs = await collectDocs(repo);
    const byLayer = Object.fromEntries(docs.map((d) => [d.layer + ":" + d.id, d]));

    expect(byLayer["knowledge:k1"].title).toBe("KB Rule");
    expect(byLayer["agent:a1"].text).toBe("agent body");
    // session entry without frontmatter id falls back to filename
    expect(docs.find((d) => d.layer === "session")?.id).toBe("main");
  });

  it("returns [] for an empty repo", async () => {
    expect(await collectDocs(repo)).toEqual([]);
  });
});
