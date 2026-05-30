import { describe, it, expect } from "vitest";
import {
  MEMORY_DIR, memoryRoot, kbDir, agentDir, sessionFile,
  dailyFile, nominationsFile, auditFile, configFile,
} from "../../src/storage/paths";

describe("paths", () => {
  const repo = "/repo";

  it("resolves the memory root", () => {
    expect(MEMORY_DIR).toBe(".claude-memory");
    expect(memoryRoot(repo)).toBe("/repo/.claude-memory");
  });

  it("resolves layer directories and files", () => {
    expect(kbDir(repo)).toBe("/repo/.claude-memory/knowledge-base");
    expect(agentDir(repo, "judge")).toBe("/repo/.claude-memory/agents/judge");
    expect(sessionFile(repo, "main")).toBe("/repo/.claude-memory/sessions/main.md");
    expect(dailyFile(repo, "2026-05-30")).toBe("/repo/.claude-memory/daily/2026-05-30.jsonl");
    expect(nominationsFile(repo)).toBe("/repo/.claude-memory/nominations/queue.jsonl");
    expect(auditFile(repo, "2026-05")).toBe("/repo/.claude-memory/audit/2026-05.jsonl");
    expect(configFile(repo)).toBe("/repo/.claude-memory/config.json");
  });

  it("sanitizes a branch name with slashes for the session filename", () => {
    expect(sessionFile(repo, "feature/foo")).toBe("/repo/.claude-memory/sessions/feature-foo.md");
  });
});
