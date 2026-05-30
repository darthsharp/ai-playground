import { describe, it, expect } from "vitest";
import type {
  EnforcementLevel,
  MatchCondition,
  KnowledgeFrontmatter,
  MarkdownEntry,
  NominationStatus,
  NominationRecord,
  AuditRecord,
  DailyRecord,
} from "../src/types";

describe("types", () => {
  it("allows constructing each shape", () => {
    const enforcement: EnforcementLevel = "hard";
    const match: MatchCondition = { tool: "Bash", pattern: "rm -rf /" };
    const kb: KnowledgeFrontmatter = {
      id: "k1",
      title: "No destructive rm",
      tags: ["safety"],
      enforcement,
      match,
      scope: "global",
      source: "manual",
      created: "2026-05-30",
    };
    const entry: MarkdownEntry<KnowledgeFrontmatter> = { frontmatter: kb, body: "Never run rm -rf /." };
    const status: NominationStatus = "nominated";
    const nom: NominationRecord = {
      id: "n1", status, type: "pattern", content: "x", created: "t", updated: "t",
    };
    const audit: AuditRecord = { id: "a1", ts: "t", kind: "verdict", data: { allow: true } };
    const daily: DailyRecord = { ts: "t", kind: "handoff", text: "done" };

    expect(entry.frontmatter.id).toBe("k1");
    expect(nom.status).toBe("nominated");
    expect(audit.kind).toBe("verdict");
    expect(daily.text).toBe("done");
  });
});
