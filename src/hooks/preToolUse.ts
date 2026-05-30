#!/usr/bin/env node
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";
import { emit, readHookInput } from "./io";

export interface PreToolUseOutput {
  hookSpecificOutput: {
    hookEventName: "PreToolUse";
    permissionDecision: "allow" | "deny";
    permissionDecisionReason: string;
  };
}

function decision(
  permissionDecision: "allow" | "deny",
  permissionDecisionReason: string,
): PreToolUseOutput {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason } };
}

export async function runPreToolUse(
  service: MemoryService,
  tool: string,
  args: unknown,
): Promise<PreToolUseOutput> {
  try {
    const verdict = await service.check(tool, args);
    return decision(
      verdict.allow ? "allow" : "deny",
      verdict.reason ?? "No memory rule blocks this action.",
    );
  } catch (err) {
    // Fail open: a corrupt knowledge base must never block legitimate work.
    // Record the failure best-effort so it is visible in the audit trail.
    await service
      .audit({ kind: "verdict", data: { allow: true, error: String(err), tool } })
      .catch(() => { /* audit failure must not crash the hook */ });
    return decision("allow", "Memory check failed; allowing by default.");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const input = await readHookInput(process.stdin);
    const repo = await resolveRepoRoot();
    const out = await runPreToolUse(new MemoryService(repo), input.tool_name ?? "", input.tool_input);
    emit(out);
  })().catch((err) => { console.error(err); process.exit(1); });
}
