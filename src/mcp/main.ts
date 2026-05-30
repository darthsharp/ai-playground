#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server";
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";

async function main(): Promise<void> {
  const repo = await resolveRepoRoot();
  const { server } = buildServer(new MemoryService(repo));
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
