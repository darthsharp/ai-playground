import path from "node:path";

export const MEMORY_DIR = ".claude-memory";

export function memoryRoot(repoRoot: string): string {
  return path.join(repoRoot, MEMORY_DIR);
}

export function kbDir(repoRoot: string): string {
  return path.join(memoryRoot(repoRoot), "knowledge-base");
}

export function agentDir(repoRoot: string, agent: string): string {
  return path.join(memoryRoot(repoRoot), "agents", agent);
}

/** Branch/session ids may contain slashes; flatten them for a safe filename. */
function safeName(id: string): string {
  return id.replace(/[/\\]/g, "-");
}

export function sessionFile(repoRoot: string, sessionId: string): string {
  return path.join(memoryRoot(repoRoot), "sessions", `${safeName(sessionId)}.md`);
}

export function dailyFile(repoRoot: string, isoDate: string): string {
  return path.join(memoryRoot(repoRoot), "daily", `${isoDate}.jsonl`);
}

export function nominationsFile(repoRoot: string): string {
  return path.join(memoryRoot(repoRoot), "nominations", "queue.jsonl");
}

export function auditFile(repoRoot: string, yearMonth: string): string {
  return path.join(memoryRoot(repoRoot), "audit", `${yearMonth}.jsonl`);
}

export function configFile(repoRoot: string): string {
  return path.join(memoryRoot(repoRoot), "config.json");
}
