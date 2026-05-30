import { describe, it, expect } from "vitest";
import { reduceNominations } from "../../src/memory/nominations";
import type { NominationRecord } from "../../src/types";

function rec(id: string, status: NominationRecord["status"]): NominationRecord {
  return { id, status, type: "pattern", content: id, created: "t", updated: status };
}

describe("reduceNominations", () => {
  it("keeps the last record per id", () => {
    const result = reduceNominations([
      rec("a", "nominated"), rec("b", "nominated"), rec("a", "promoted"),
    ]);
    const byId = Object.fromEntries(result.map((r) => [r.id, r.status]));
    expect(byId).toEqual({ a: "promoted", b: "nominated" });
  });

  it("returns [] for no records", () => {
    expect(reduceNominations([])).toEqual([]);
  });
});
