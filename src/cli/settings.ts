import { promises as fs } from "node:fs";
import path from "node:path";

const HOOK_EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"] as const;
type HookEvent = (typeof HOOK_EVENTS)[number];

const HOOK_SCRIPT: Record<HookEvent, string> = {
  SessionStart: "dist/hooks/sessionStart.js",
  UserPromptSubmit: "dist/hooks/userPromptSubmit.js",
  PreToolUse: "dist/hooks/preToolUse.js",
  PostToolUse: "dist/hooks/postToolUse.js",
  Stop: "dist/hooks/stop.js",
};

const MARKER = "claude-memory";

interface SettingsShape {
  mcpServers?: Record<string, unknown>;
  hooks?: Record<string, unknown[]>;
  [key: string]: unknown;
}

const MARKER_COMMENT = `# ${MARKER}`;

function hookEntry(script: string) {
  return {
    matcher: "*",
    hooks: [{ type: "command", command: `node ${script} ${MARKER_COMMENT}` }],
  };
}

// Only our own command entries carry the marker comment; matching on the command
// string (not the whole serialized entry) avoids dropping a user's unrelated hook
// that merely happens to contain the substring "claude-memory" elsewhere.
function isOurHookEntry(entry: unknown): boolean {
  const hooks = (entry as { hooks?: Array<{ command?: unknown }> }).hooks;
  return Array.isArray(hooks)
    && hooks.some((h) => typeof h.command === "string" && h.command.includes(MARKER_COMMENT));
}

export async function patchSettings(repo: string): Promise<void> {
  const file = path.join(repo, ".claude", "settings.json");
  let cfg: SettingsShape = {};
  try {
    cfg = JSON.parse(await fs.readFile(file, "utf8")) as SettingsShape;
  } catch {
    cfg = {};
  }

  cfg.mcpServers = cfg.mcpServers ?? {};
  cfg.mcpServers["claude-memory"] = {
    command: "node",
    args: ["dist/mcp/main.js"],
  };

  cfg.hooks = cfg.hooks ?? {};
  for (const evt of HOOK_EVENTS) {
    const existing = (cfg.hooks[evt] as unknown[] | undefined) ?? [];
    const withoutOurs = existing.filter((e) => !isOurHookEntry(e));
    cfg.hooks[evt] = [...withoutOurs, hookEntry(HOOK_SCRIPT[evt])];
  }

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}
