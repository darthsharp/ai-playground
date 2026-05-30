import { describe, it, expect } from "vitest";
import { evaluateMatch } from "../../src/enforce/match";
import type { MatchCondition } from "../../src/types";

describe("evaluateMatch", () => {
  const rmRule: MatchCondition = { tool: "Bash", pattern: "rm\\s+-rf\\s+/" };

  it("matches when tool and pattern both hit the serialized args", () => {
    expect(evaluateMatch(rmRule, "Bash", { command: "rm -rf /" })).toBe(true);
  });

  it("does not match a different tool", () => {
    expect(evaluateMatch(rmRule, "Edit", { command: "rm -rf /" })).toBe(false);
  });

  it("does not match when the pattern is absent", () => {
    expect(evaluateMatch(rmRule, "Bash", { command: "ls -la" })).toBe(false);
  });

  it("treats an invalid regex as non-matching (fail-open on bad rules)", () => {
    const bad: MatchCondition = { tool: "Bash", pattern: "(" };
    expect(evaluateMatch(bad, "Bash", { command: "anything" })).toBe(false);
  });
});
