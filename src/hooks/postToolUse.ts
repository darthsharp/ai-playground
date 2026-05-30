#!/usr/bin/env node
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";
import { emit, readHookInput } from "./io";

export interface PostToolUseResult {
  nominated: boolean;
  id?: string;
}

export async function runPostToolUse(
  service: MemoryService,
  toolName: string,
  toolResponse: unknown,
): Promise<PostToolUseResult> {
  const resp = toolResponse as { error?: unknown } | undefined;
  if (resp && resp.error) {
    const id = await service.nominate({
      type: "failure",
      content: `Tool ${toolName} failed: ${JSON.stringify(resp.error)}`,
      evidence: JSON.stringify(resp.error),
    });
    return { nominated: true, id };
  }
  return { nominated: false };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const input = await readHookInput(process.stdin);
    const repo = await resolveRepoRoot();
    await runPostToolUse(new MemoryService(repo), input.tool_name ?? "", input.tool_response);
    emit({ hookSpecificOutput: { hookEventName: "PostToolUse" } });
  })().catch((err) => { console.error(err); process.exit(1); });
}
