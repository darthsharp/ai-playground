import type { MatchCondition } from "../types";

export function evaluateMatch(
  condition: MatchCondition,
  tool: string,
  args: unknown,
): boolean {
  if (condition.tool !== tool) return false;
  let regex: RegExp;
  try {
    regex = new RegExp(condition.pattern);
  } catch {
    return false; // malformed rule must never block legitimate work
  }
  const serialized = typeof args === "string" ? args : JSON.stringify(args ?? {});
  return regex.test(serialized);
}
