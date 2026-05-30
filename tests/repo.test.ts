import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRepoRoot } from "../src/repo";

describe("resolveRepoRoot", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "repo-"));
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("walks up to the directory containing .claude-memory", async () => {
    await fs.mkdir(path.join(root, ".claude-memory"), { recursive: true });
    const nested = path.join(root, "a", "b");
    await fs.mkdir(nested, { recursive: true });
    expect(await resolveRepoRoot(nested)).toBe(root);
  });

  it("falls back to the start dir when nothing is found", async () => {
    const nested = path.join(root, "x");
    await fs.mkdir(nested, { recursive: true });
    expect(await resolveRepoRoot(nested)).toBe(nested);
  });
});
