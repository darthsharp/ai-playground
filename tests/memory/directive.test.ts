import { describe, it, expect } from "vitest";
import { MEMORY_DIRECTIVE } from "../../src/memory/directive";

describe("MEMORY_DIRECTIVE", () => {
  it("states the tools and that usage is mandatory", () => {
    expect(MEMORY_DIRECTIVE).toMatch(/memory_search/);
    expect(MEMORY_DIRECTIVE).toMatch(/memory_bootstrap/);
    expect(MEMORY_DIRECTIVE.toLowerCase()).toMatch(/mandatory|must|zwingend|pflicht/);
  });
});
