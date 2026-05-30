import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runUserPromptSubmit } from "../../src/hooks/userPromptSubmit";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runUserPromptSubmit", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "ups-"));
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching" }, body: "enable prompt caching",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("injects matching memory snippets for the prompt", async () => {
    const out = await runUserPromptSubmit(new MemoryService(repo), "how do I set up caching?");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/Caching/);
  });

  it("emits an empty-but-valid output when nothing matches", async () => {
    const out = await runUserPromptSubmit(new MemoryService(repo), "unrelated zzz");
    expect(out.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/No matching memory/);
  });
});
