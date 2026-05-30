#!/usr/bin/env node
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";
import { emit, readHookInput } from "./io";

export async function runStop(service: MemoryService, summary: string): Promise<void> {
  await service.dailyAppend({ kind: "handoff", text: summary });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const input = await readHookInput(process.stdin);
    const repo = await resolveRepoRoot();
    const summary = typeof input.summary === "string" ? input.summary : "Session ended.";
    await runStop(new MemoryService(repo), summary);
    emit({ hookSpecificOutput: { hookEventName: "Stop" } });
  })().catch((err) => { console.error(err); process.exit(1); });
}
