import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSessionStart } from "../../src/hooks/sessionStart";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runSessionStart", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "ss-"));
    await writeEntry(path.join(kbDir(repo), "h.md"), {
      frontmatter: { id: "h1", title: "Hard rule", enforcement: "hard" }, body: "obey",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("emits additionalContext with the directive and hard rules", async () => {
    const out = await runSessionStart(new MemoryService(repo));
    expect(out.hookSpecificOutput.hookEventName).toBe("SessionStart");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/MANDATORY/);
    expect(out.hookSpecificOutput.additionalContext).toMatch(/Hard rule/);
  });
});
