import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeTools } from "../../src/mcp/tools";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("makeTools", () => {
  let repo: string;
  let tools: ReturnType<typeof makeTools>;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "tools-"));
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

  it("exposes the expected tool names", () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      "memory_audit", "memory_bootstrap", "memory_daily_append",
      "memory_get", "memory_list_nominations", "memory_nominate",
      "memory_promote", "memory_reject", "memory_search", "memory_session_update",
    ]);
  });

  it("memory_search returns text content with hits", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching" }, body: "prompt caching tips",
    });
    const res = await tool("memory_search").handler({ query: "caching" });
    expect(res.content[0].type).toBe("text");
    expect(res.content[0].text).toMatch(/k1/);
  });

  it("memory_bootstrap returns the directive", async () => {
    const res = await tool("memory_bootstrap").handler({});
    expect(res.content[0].text).toMatch(/MANDATORY/);
  });
});
