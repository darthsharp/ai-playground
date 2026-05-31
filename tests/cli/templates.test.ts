import { describe, it, expect } from "vitest";
import { MEMORY_REVIEW_COMMAND, AGENT_PREAMBLE } from "../../src/cli/templates";

describe("templates", () => {
  it("review command instructs the judge to use the MCP tools", () => {
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_list_nominations/);
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_promote/);
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_reject/);
  });

  it("agent preamble states memory usage is mandatory", () => {
    expect(AGENT_PREAMBLE).toMatch(/memory_bootstrap/);
    expect(AGENT_PREAMBLE.toUpperCase()).toMatch(/MANDATORY/);
  });
});
