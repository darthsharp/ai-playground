#!/usr/bin/env node
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";
import { emit } from "./io";

export interface SessionStartOutput {
  hookSpecificOutput: {
    hookEventName: "SessionStart";
    additionalContext: string;
  };
}

export async function runSessionStart(service: MemoryService): Promise<SessionStartOutput> {
  const boot = await service.bootstrap();
  const lines = [boot.directive, ""];
  if (boot.hardRules.length > 0) {
    lines.push("Hard rules in effect:");
    for (const r of boot.hardRules) lines.push(`- ${r.title}: ${r.body}`);
    lines.push("");
  }
  if (boot.lastHandoff) lines.push(`Last handoff: ${boot.lastHandoff}`);
  return {
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: lines.join("\n").trim(),
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  resolveRepoRoot()
    .then((repo) => runSessionStart(new MemoryService(repo)))
    .then((out) => emit(out))
    .catch((err) => { console.error(err); process.exit(1); });
}
