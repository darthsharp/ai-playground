import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildServer } from "../../src/mcp/server";
import { MemoryService } from "../../src/memory/service";

describe("buildServer", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "srv-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("builds an McpServer with the memory instructions and tools without throwing", () => {
    const { server, instructions } = buildServer(new MemoryService(repo));
    expect(instructions).toMatch(/MANDATORY/);
    expect(server).toBeDefined();
  });
});
