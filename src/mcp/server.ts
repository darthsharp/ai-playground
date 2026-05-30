import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { MemoryService } from "../memory/service";
import { makeTools } from "./tools";
import { MEMORY_DIRECTIVE } from "../memory/directive";

export function buildServer(service: MemoryService): { server: McpServer; instructions: string } {
  const instructions = MEMORY_DIRECTIVE;
  const server = new McpServer(
    { name: "claude-memory", version: "0.0.1" },
    { instructions },
  );

  for (const tool of makeTools(service)) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      tool.handler as unknown as ToolCallback<ZodRawShapeCompat>,
    );
  }

  return { server, instructions };
}
