import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeTools } from "../../src/mcp/tools";
import { MemoryService } from "../../src/memory/service";

describe("learning tools", () => {
  let repo: string;
  let tools: ReturnType<typeof makeTools>;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "lt-"));
    tools = makeTools(new MemoryService(repo));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  function tool(name: string) {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`missing tool ${name}`);
    return t;
  }

  it("exposes the learning tools", () => {
    const names = tools.map((t) => t.name);
    for (const n of ["memory_nominate", "memory_list_nominations", "memory_promote", "memory_reject"]) {
      expect(names).toContain(n);
    }
  });

  it("nominate then list then promote round-trips", async () => {
    const nomRes = await tool("memory_nominate").handler({ type: "pattern", content: "Use lockfiles" });
    const id = JSON.parse(nomRes.content[0].text).id;
    const listRes = await tool("memory_list_nominations").handler({});
    expect(listRes.content[0].text).toMatch(/Use lockfiles/);
    const promRes = await tool("memory_promote").handler({ id });
    expect(JSON.parse(promRes.content[0].text).promoted).toBe(true);
  });
});
