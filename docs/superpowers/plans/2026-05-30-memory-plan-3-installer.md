# Multi-Layer Memory — Plan 3: Installer-CLI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine `claude-memory`-CLI mit `init`, `update`, `doctor`, `review`, die das Memory in jedes Git-Repo installiert: Speicher-Struktur scaffolden, `config.json` + `.gitattributes` + `.gitignore` schreiben, `CLAUDE.md`-Pflichtblock idempotent patchen und `.claude/settings.json` (Hooks + MCP-Registrierung) verdrahten.

**Architecture:** Reine, idempotente Patch-/Scaffold-Funktionen über einem Repo-Pfad, getrennt nach Verantwortung (Verzeichnisse, CLAUDE.md, settings.json). Ein dünner Command-Dispatcher (`util.parseArgs`) ruft sie. Alle Schreibvorgänge sind wiederholbar (Marker-Blöcke, Merge statt Überschreiben), damit `init` und `update` denselben Code teilen.

**Tech Stack:** Node.js (ESM), TypeScript, Vitest, `node:util` parseArgs (keine CLI-Lib nötig).

**Voraussetzung:** Plan 1 + Plan 2 abgeschlossen.
**Spec:** `docs/superpowers/specs/2026-05-30-multi-layer-memory-design.md` (Abschnitte 4, 10, 12).

---

## Datei-Struktur (dieser Plan)

| Datei | Verantwortung |
|-------|---------------|
| `src/cli/scaffold.ts` | `.claude-memory/`-Struktur + config.json + .gitattributes + .gitignore |
| `src/cli/claudemd.ts` | Idempotenter Pflichtblock in `CLAUDE.md` (Marker) |
| `src/cli/settings.ts` | Idempotentes Merge von Hooks + MCP-Server in `.claude/settings.json` |
| `src/cli/commands.ts` | `init`, `update`, `doctor`, `review` |
| `src/cli/main.ts` | Arg-Parsing + Dispatch + Entry-Point |
| `tests/cli/*.test.ts` | Tests je Modul über temporäre Repos |

---

## Task 1: Scaffold der Speicher-Struktur

**Files:**
- Create: `src/cli/scaffold.ts`
- Test: `tests/cli/scaffold.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/scaffold.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaffold } from "../../src/cli/scaffold";

async function exists(p: string): Promise<boolean> {
  try { await fs.stat(p); return true; } catch { return false; }
}

describe("scaffold", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "scaffold-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates the layer directories and config/attributes files", async () => {
    await scaffold(repo);
    const m = path.join(repo, ".claude-memory");
    expect(await exists(path.join(m, "knowledge-base"))).toBe(true);
    expect(await exists(path.join(m, "agents"))).toBe(true);
    expect(await exists(path.join(m, "sessions"))).toBe(true);
    expect(await exists(path.join(m, "daily"))).toBe(true);
    expect(await exists(path.join(m, "nominations"))).toBe(true);
    expect(await exists(path.join(m, "audit"))).toBe(true);
    expect(await exists(path.join(m, "config.json"))).toBe(true);

    const attrs = await fs.readFile(path.join(m, ".gitattributes"), "utf8");
    expect(attrs).toMatch(/\*\.jsonl merge=union/);
    const ignore = await fs.readFile(path.join(m, ".gitignore"), "utf8");
    expect(ignore).toMatch(/index\//);
  });

  it("is idempotent and does not clobber an existing config", async () => {
    await scaffold(repo);
    const cfg = path.join(repo, ".claude-memory", "config.json");
    await fs.writeFile(cfg, JSON.stringify({ autoPromote: true }), "utf8");
    await scaffold(repo);
    expect(JSON.parse(await fs.readFile(cfg, "utf8")).autoPromote).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/scaffold.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/scaffold`.

- [ ] **Step 3: Write the implementation**

`src/cli/scaffold.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";
import { memoryRoot, configFile } from "../storage/paths";
import { DEFAULT_CONFIG } from "../storage/config";

const LAYER_DIRS = ["knowledge-base", "agents", "sessions", "daily", "nominations", "audit"];
const GITATTRIBUTES = "*.jsonl merge=union\n";
const GITIGNORE = "index/\n";

async function writeIfAbsent(file: string, content: string): Promise<void> {
  try {
    await fs.stat(file);
  } catch {
    await fs.writeFile(file, content, "utf8");
  }
}

export async function scaffold(repo: string): Promise<void> {
  const root = memoryRoot(repo);
  for (const dir of LAYER_DIRS) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
  }
  await writeIfAbsent(configFile(repo), JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n");
  await fs.writeFile(path.join(root, ".gitattributes"), GITATTRIBUTES, "utf8");
  await fs.writeFile(path.join(root, ".gitignore"), GITIGNORE, "utf8");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/scaffold.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/scaffold.ts tests/cli/scaffold.test.ts
git commit -m "feat: add memory structure scaffolding"
```

---

## Task 2: CLAUDE.md-Pflichtblock (idempotent)

**Files:**
- Create: `src/cli/claudemd.ts`
- Test: `tests/cli/claudemd.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/claudemd.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { patchClaudeMd } from "../../src/cli/claudemd";

describe("patchClaudeMd", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cmd-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates CLAUDE.md with the directive block when absent", async () => {
    await patchClaudeMd(repo);
    const content = await fs.readFile(path.join(repo, "CLAUDE.md"), "utf8");
    expect(content).toMatch(/<!-- claude-memory:start -->/);
    expect(content).toMatch(/MANDATORY/);
    expect(content).toMatch(/<!-- claude-memory:end -->/);
  });

  it("preserves existing content and is idempotent", async () => {
    const file = path.join(repo, "CLAUDE.md");
    await fs.writeFile(file, "# My project\n\nExisting notes.\n", "utf8");
    await patchClaudeMd(repo);
    await patchClaudeMd(repo);
    const content = await fs.readFile(file, "utf8");
    expect(content).toMatch(/# My project/);
    expect(content).toMatch(/Existing notes\./);
    expect(content.match(/claude-memory:start/g)?.length).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/claudemd.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/claudemd`.

- [ ] **Step 3: Write the implementation**

`src/cli/claudemd.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";
import { MEMORY_DIRECTIVE } from "../memory/directive";

const START = "<!-- claude-memory:start -->";
const END = "<!-- claude-memory:end -->";

function block(): string {
  return [START, "", "## Memory (mandatory)", "", MEMORY_DIRECTIVE, "", END].join("\n");
}

export async function patchClaudeMd(repo: string): Promise<void> {
  const file = path.join(repo, "CLAUDE.md");
  let existing = "";
  try {
    existing = await fs.readFile(file, "utf8");
  } catch {
    existing = "";
  }

  const region = new RegExp(`${START}[\\s\\S]*?${END}`);
  let next: string;
  if (region.test(existing)) {
    next = existing.replace(region, block());
  } else {
    const sep = existing.length > 0 && !existing.endsWith("\n\n") ? "\n\n" : "";
    next = existing + sep + block() + "\n";
  }
  await fs.writeFile(file, next, "utf8");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/claudemd.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/claudemd.ts tests/cli/claudemd.test.ts
git commit -m "feat: idempotently patch CLAUDE.md with memory directive"
```

---

## Task 3: settings.json patchen (Hooks + MCP)

**Files:**
- Create: `src/cli/settings.ts`
- Test: `tests/cli/settings.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/settings.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { patchSettings } from "../../src/cli/settings";

async function readJson(p: string) {
  return JSON.parse(await fs.readFile(p, "utf8"));
}

describe("patchSettings", () => {
  let repo: string;
  let file: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "set-"));
    file = path.join(repo, ".claude", "settings.json");
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("registers the MCP server and all five hook events", async () => {
    await patchSettings(repo);
    const cfg = await readJson(file);
    expect(cfg.mcpServers["claude-memory"].command).toBeDefined();
    for (const evt of ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"]) {
      expect(cfg.hooks[evt]).toBeDefined();
    }
  });

  it("preserves unrelated existing settings and is idempotent", async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ env: { FOO: "bar" }, hooks: {} }), "utf8");
    await patchSettings(repo);
    await patchSettings(repo);
    const cfg = await readJson(file);
    expect(cfg.env.FOO).toBe("bar");
    // idempotent: SessionStart has exactly one claude-memory hook entry
    const entries = JSON.stringify(cfg.hooks.SessionStart);
    expect(entries.match(/claude-memory/g)?.length).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/settings.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/settings`.

- [ ] **Step 3: Write the implementation**

`src/cli/settings.ts`:
```ts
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

function hookEntry(script: string) {
  return {
    matcher: "*",
    hooks: [{ type: "command", command: `node ${script} # ${MARKER}` }],
  };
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
    const withoutOurs = existing.filter((e) => !JSON.stringify(e).includes(MARKER));
    cfg.hooks[evt] = [...withoutOurs, hookEntry(HOOK_SCRIPT[evt])];
  }

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/settings.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/settings.ts tests/cli/settings.test.ts
git commit -m "feat: idempotently patch .claude/settings.json with hooks and MCP"
```

---

## Task 4: Commands (init/update/doctor/review)

**Files:**
- Create: `src/cli/commands.ts`
- Test: `tests/cli/commands.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/commands.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { init, doctor, review } from "../../src/cli/commands";
import { appendJsonl } from "../../src/storage/jsonlStore";
import { nominationsFile } from "../../src/storage/paths";

async function exists(p: string): Promise<boolean> {
  try { await fs.stat(p); return true; } catch { return false; }
}

describe("commands", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cmd-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("init scaffolds, patches CLAUDE.md and settings.json", async () => {
    await init(repo);
    expect(await exists(path.join(repo, ".claude-memory", "config.json"))).toBe(true);
    expect(await exists(path.join(repo, "CLAUDE.md"))).toBe(true);
    expect(await exists(path.join(repo, ".claude", "settings.json"))).toBe(true);
  });

  it("doctor reports ok=true after init and ok=false before", async () => {
    expect((await doctor(repo)).ok).toBe(false);
    await init(repo);
    const report = await doctor(repo);
    expect(report.ok).toBe(true);
    expect(report.checks.find((c) => c.name === "structure")?.ok).toBe(true);
  });

  it("review lists proposed nominations", async () => {
    await init(repo);
    await appendJsonl(nominationsFile(repo), {
      id: "n1", status: "proposed", type: "pattern", content: "Use X", created: "t", updated: "t",
    });
    const proposed = await review(repo);
    expect(proposed.map((n) => n.id)).toEqual(["n1"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/commands.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/commands`.

- [ ] **Step 3: Write the implementation**

`src/cli/commands.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";
import { scaffold } from "./scaffold";
import { patchClaudeMd } from "./claudemd";
import { patchSettings } from "./settings";
import { memoryRoot, configFile, nominationsFile } from "../storage/paths";
import { readJsonl } from "../storage/jsonlStore";
import type { NominationRecord } from "../types";

export async function init(repo: string): Promise<void> {
  await scaffold(repo);
  await patchClaudeMd(repo);
  await patchSettings(repo);
}

// update re-runs the same idempotent steps; structure/config are preserved.
export async function update(repo: string): Promise<void> {
  await init(repo);
}

export interface DoctorCheck { name: string; ok: boolean; detail: string }
export interface DoctorReport { ok: boolean; checks: DoctorCheck[] }

async function exists(p: string): Promise<boolean> {
  try { await fs.stat(p); return true; } catch { return false; }
}

export async function doctor(repo: string): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];

  const structureOk = await exists(memoryRoot(repo)) && await exists(configFile(repo));
  checks.push({ name: "structure", ok: structureOk, detail: ".claude-memory + config.json" });

  const settingsOk = await exists(path.join(repo, ".claude", "settings.json"));
  checks.push({ name: "settings", ok: settingsOk, detail: ".claude/settings.json present" });

  const claudeMdOk = await exists(path.join(repo, "CLAUDE.md"));
  checks.push({ name: "claude-md", ok: claudeMdOk, detail: "CLAUDE.md present" });

  return { ok: checks.every((c) => c.ok), checks };
}

export async function review(repo: string): Promise<NominationRecord[]> {
  const all = await readJsonl<NominationRecord>(nominationsFile(repo));
  // reduce to latest status per id, then keep only "proposed"
  const latest = new Map<string, NominationRecord>();
  for (const rec of all) latest.set(rec.id, rec);
  return [...latest.values()].filter((n) => n.status === "proposed");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/commands.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands.ts tests/cli/commands.test.ts
git commit -m "feat: add init/update/doctor/review commands"
```

---

## Task 5: CLI-Entry-Point + Arg-Parsing

**Files:**
- Create: `src/cli/main.ts`
- Modify: `package.json` (bin)
- Test: `tests/cli/main.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/main.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../../src/cli/main";

describe("cli run", () => {
  let repo: string;
  let logs: string[];

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "main-"));
    logs = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.join(" ")); });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("runs init against --repo and reports success", async () => {
    const code = await run(["init", "--repo", repo]);
    expect(code).toBe(0);
    expect(await fs.stat(path.join(repo, ".claude-memory"))).toBeDefined();
  });

  it("returns non-zero for an unknown command", async () => {
    const code = await run(["frobnicate", "--repo", repo]);
    expect(code).toBe(1);
  });

  it("doctor prints a checklist and returns 0 after init", async () => {
    await run(["init", "--repo", repo]);
    logs.length = 0;
    const code = await run(["doctor", "--repo", repo]);
    expect(code).toBe(0);
    expect(logs.join("\n")).toMatch(/structure/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/main.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/main`.

- [ ] **Step 3: Write the implementation**

`src/cli/main.ts`:
```ts
#!/usr/bin/env node
import { parseArgs } from "node:util";
import { init, update, doctor, review } from "./commands";
import { resolveRepoRoot } from "../repo";

export async function run(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { repo: { type: "string" } },
  });
  const command = positionals[0];
  const repo = values.repo ? await resolveRepoRoot(values.repo) : await resolveRepoRoot();

  switch (command) {
    case "init":
      await init(repo);
      console.log(`claude-memory initialised in ${repo}`);
      return 0;
    case "update":
      await update(repo);
      console.log(`claude-memory updated in ${repo}`);
      return 0;
    case "doctor": {
      const report = await doctor(repo);
      for (const c of report.checks) {
        console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
      }
      return report.ok ? 0 : 1;
    }
    case "review": {
      const proposed = await review(repo);
      if (proposed.length === 0) console.log("No proposed nominations.");
      for (const n of proposed) console.log(`- [${n.id}] ${n.content}`);
      return 0;
    }
    default:
      console.log("Usage: claude-memory <init|update|doctor|review> [--repo <path>]");
      return 1;
  }
}

// Entry-Point: only run when executed directly.
if (import.meta.url === `file://${process.argv[1]}`) {
  run(process.argv.slice(2)).then((code) => process.exit(code));
}
```

Add to `package.json` `"bin"` block (alongside the MCP bin from Plan 2):
```json
  "bin": {
    "claude-memory": "dist/cli/main.js",
    "claude-memory-mcp": "dist/mcp/main.js"
  },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/main.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Run the full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: PASS — all tests pass; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/cli/main.ts package.json tests/cli/main.test.ts
git commit -m "feat: add claude-memory CLI entry point"
```

---

## Self-Review-Ergebnis (Plan 3)

- **Spec-Abdeckung:** `init/update/doctor/review` (Abschnitt 12) ✓; `.gitattributes` `merge=union` + Layout (Abschnitt 4) ✓; CLAUDE.md-Pflichtblock + MCP-Registrierung + Hook-Verdrahtung (Abschnitt 10) ✓. Agent-Preamble-Patch ist als optionaler Zusatz vermerkt (s. u.).
- **Platzhalter:** keine — vollständiger Code je Schritt.
- **Typ-Konsistenz:** Hook-Script-Pfade (`dist/hooks/*.js`) entsprechen den in Plan 4 erstellten Dateien; MCP-Bin-Pfad `dist/mcp/main.js` stimmt mit Plan 2 überein. `NominationRecord`/`readJsonl`/Pfad-Helfer aus Plan 1 unverändert genutzt.
- **Querverweis:** `patchSettings` referenziert Hook-Scripts, die **Plan 4** erstellt. Bis dahin sind die Hooks registriert, aber die Script-Dateien existieren erst nach Plan 4 — beim Ausführen in der Reihenfolge 1→2→3→4 unkritisch (Hooks feuern erst nach Build).
- **Optionaler Zusatz (Agent-Preamble):** Das idempotente Einsetzen eines Preambles in vorhandene `.claude/agents/*.md` wird als eigene Funktion `patchAgentPreamble(repo)` analog zu `patchClaudeMd` ergänzt, sobald Agent-Definitionen im Ziel-Repo existieren. Spezifiziert in Plan 5 (Verankerungs-Feinschliff), da dort die Agent-/Judge-Definitionen entstehen.
