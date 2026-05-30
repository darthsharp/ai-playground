import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../../src/mcp/server";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("MCP round-trip", () => {
  let repo: string;
  let client: Client;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-rt-"));
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching", enforcement: "hard" },
      body: "use prompt caching",
    });
    const { server } = buildServer(new MemoryService(repo));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: "test-client", version: "0.0.0" });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("calls memory_bootstrap through the protocol and gets the directive", async () => {
    const res: any = await client.callTool({ name: "memory_bootstrap", arguments: {} });
    const text = res.content[0].text as string;
    expect(text).toMatch(/MANDATORY/);
    expect(text).toMatch(/k1/);
  });

  it("calls memory_search through the protocol and gets a hit", async () => {
    const res: any = await client.callTool({ name: "memory_search", arguments: { query: "caching" } });
    expect(res.content[0].text).toMatch(/k1/);
  });
});
