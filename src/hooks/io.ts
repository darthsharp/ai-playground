import type { Readable } from "node:stream";

export interface HookInput {
  hook_event_name?: string;
  prompt?: string;
  tool_name?: string;
  tool_input?: unknown;
  tool_response?: unknown;
  session_id?: string;
  [key: string]: unknown;
}

export async function readHookInput(stream: Readable): Promise<HookInput> {
  let raw = "";
  for await (const chunk of stream) raw += chunk;
  raw = raw.trim();
  if (raw.length === 0) return {};
  return JSON.parse(raw) as HookInput;
}

export function emit(output: unknown): void {
  process.stdout.write(JSON.stringify(output));
}
