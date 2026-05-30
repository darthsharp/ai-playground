import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runPreToolUse } from "../../src/hooks/preToolUse";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runPreToolUse", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "pre-"));
    await writeEntry(path.join(kbDir(repo), "h.md"), {
      frontmatter: {
        id: "h1", title: "No rm -rf root", enforcement: "hard",
        match: { tool: "Bash", pattern: "rm\\s+-rf\\s+/" },
      },
      body: "Never delete the root.",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("denies a violating Bash command", async () => {
    const out = await runPreToolUse(new MemoryService(repo), "Bash", { command: "rm -rf /" });
    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/No rm -rf root/);
  });

  it("allows a harmless command", async () => {
    const out = await runPreToolUse(new MemoryService(repo), "Bash", { command: "ls" });
    expect(out.hookSpecificOutput.permissionDecision).toBe("allow");
  });

  it("fails open (allow) when check throws, without crashing", async () => {
    const svc = new MemoryService(repo);
    // simulate a corrupt-KB failure inside check()
    (svc as unknown as { check: () => Promise<never> }).check = async () => {
      throw new Error("corrupt KB");
    };
    const out = await runPreToolUse(svc, "Bash", { command: "anything" });
    expect(out.hookSpecificOutput.permissionDecision).toBe("allow");
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/check failed/i);
  });
});
