import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { copyReviewCommand, patchAgentPreamble } from "../../src/cli/install-extras";
import { init } from "../../src/cli/commands";

describe("install extras", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "extras-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("copyReviewCommand writes .claude/commands/memory-review.md", async () => {
    await copyReviewCommand(repo);
    const content = await fs.readFile(path.join(repo, ".claude", "commands", "memory-review.md"), "utf8");
    expect(content).toMatch(/memory_promote/);
  });

  it("patchAgentPreamble idempotently injects the preamble into agent files", async () => {
    const agentFile = path.join(repo, ".claude", "agents", "reviewer.md");
    await fs.mkdir(path.dirname(agentFile), { recursive: true });
    await fs.writeFile(agentFile, "---\nname: reviewer\n---\nDo reviews.\n", "utf8");
    await patchAgentPreamble(repo);
    await patchAgentPreamble(repo);
    const content = await fs.readFile(agentFile, "utf8");
    expect(content).toMatch(/Do reviews\./);
    expect(content.match(/agent-preamble:start/g)?.length).toBe(1);
  });

  it("init also installs the review command", async () => {
    await init(repo);
    expect(await fs.stat(path.join(repo, ".claude", "commands", "memory-review.md"))).toBeDefined();
  });
});
