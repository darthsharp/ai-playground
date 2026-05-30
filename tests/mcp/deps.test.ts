import { describe, it, expect } from "vitest";

describe("mcp deps", () => {
  it("can import the MCP server SDK and zod", async () => {
    const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
    const { z } = await import("zod");
    expect(typeof McpServer).toBe("function");
    expect(typeof z.object).toBe("function");
  });
});
