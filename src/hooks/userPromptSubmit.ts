#!/usr/bin/env node
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";
import { emit, readHookInput } from "./io";

export interface UserPromptSubmitOutput {
  hookSpecificOutput: {
    hookEventName: "UserPromptSubmit";
    additionalContext: string;
  };
}

export async function runUserPromptSubmit(
  service: MemoryService,
  prompt: string,
): Promise<UserPromptSubmitOutput> {
  const hits = await service.search(prompt, { limit: 5 });
  const context = hits.length === 0
    ? "No matching memory entries."
    : ["Relevant memory:", ...hits.map((h) => `- [${h.id}] ${h.title}: ${h.snippet}`)].join("\n");
  return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const input = await readHookInput(process.stdin);
    const repo = await resolveRepoRoot();
    const out = await runUserPromptSubmit(new MemoryService(repo), input.prompt ?? "");
    emit(out);
  })().catch((err) => { console.error(err); process.exit(1); });
}
