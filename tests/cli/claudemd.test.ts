import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { patchClaudeMd } from "../../src/cli/claudemd";

describe("patchClaudeMd", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cmd-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates CLAUDE.md with the directive block when absent", async () => {
    await patchClaudeMd(repo);
    const content = await fs.readFile(path.join(repo, "CLAUDE.md"), "utf8");
    expect(content).toMatch(/<!-- claude-memory:start -->/);
    expect(content).toMatch(/MANDATORY/);
    expect(content).toMatch(/<!-- claude-memory:end -->/);
  });

  it("preserves existing content and is idempotent", async () => {
    const file = path.join(repo, "CLAUDE.md");
    await fs.writeFile(file, "# My project\n\nExisting notes.\n", "utf8");
    await patchClaudeMd(repo);
    await patchClaudeMd(repo);
    const content = await fs.readFile(file, "utf8");
    expect(content).toMatch(/# My project/);
    expect(content).toMatch(/Existing notes\./);
    expect(content.match(/claude-memory:start/g)?.length).toBe(1);
  });
});
