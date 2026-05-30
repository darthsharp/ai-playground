# Multi-Layer Memory — Plan 1: Fundament (Package + Storage-Layer) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Das TypeScript-Projektgerüst und den Storage-Layer (Markdown + JSONL + Config) als testbares Fundament aufbauen, auf dem MCP-Server, Hooks, Installer und Lern-Pipeline später aufsetzen.

**Architecture:** Reine, seiteneffektarme Storage-Module mit Dateisystem-I/O. Markdown (via `gray-matter`) für editierbare Schichten (KB/Agent/Session), append-only JSONL für chronologische Schichten (Daily/Nominations/Audit). Zentrale Pfad- und Config-Auflösung. Alle Module sind ohne MCP/Hooks isoliert testbar.

**Tech Stack:** Node.js (ESM), TypeScript (strict, moduleResolution=Bundler), Vitest, gray-matter.

**Spec:** `docs/superpowers/specs/2026-05-30-multi-layer-memory-design.md` (Abschnitte 4, 5, 12).

---

## Datei-Struktur (dieser Plan)

| Datei | Verantwortung |
|-------|---------------|
| `package.json`, `tsconfig.json`, `vitest.config.ts` | Toolchain |
| `src/types.ts` | Geteilte Typen (Entries, Records, Status, Enforcement) |
| `src/storage/paths.ts` | Auflösung aller `.claude-memory/`-Pfade |
| `src/storage/frontmatter.ts` | Markdown ↔ {frontmatter, body} (deterministisch) |
| `src/storage/markdownStore.ts` | CRUD/List für Markdown-Schichten (KB/Agent/Session) |
| `src/storage/jsonlStore.ts` | Append/Read für JSONL-Schichten (Daily/Nominations/Audit) |
| `src/storage/config.ts` | `config.json` laden + Defaults |
| `tests/storage/*.test.ts` | Tests je Modul |

---

## Task 1: Projekt-Toolchain & Smoke-Test

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Test: `tests/smoke.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/smoke.test.ts`:
```ts
import { describe, it, expect } from "vitest";

describe("toolchain", () => {
  it("runs vitest with TypeScript", () => {
    const value: number = 1 + 1;
    expect(value).toBe(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/smoke.test.ts`
Expected: FAIL — `vitest` not installed / command not found (no `package.json` yet).

- [ ] **Step 3: Create toolchain config files**

`package.json`:
```json
{
  "name": "claude-memory",
  "version": "0.0.1",
  "type": "module",
  "private": true,
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "gray-matter": "^4.0.3"
  },
  "devDependencies": {
    "@types/node": "^20.14.0",
    "typescript": "^5.5.4",
    "vitest": "^2.0.5"
  }
}
```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "types": ["node"],
    "outDir": "dist",
    "rootDir": "."
  },
  "include": ["src", "tests"]
}
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
```

`.gitignore`:
```
node_modules/
dist/
.claude-memory/index/
```

- [ ] **Step 4: Install dependencies**

Run: `npm install`
Expected: `node_modules/` created, no errors.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test`
Expected: PASS — 1 test passed.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts .gitignore tests/smoke.test.ts
git commit -m "chore: scaffold TypeScript + vitest toolchain"
```

---

## Task 2: Geteilte Typen

**Files:**
- Create: `src/types.ts`
- Test: `tests/types.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/types.test.ts` (kompiliert nur, wenn die Typen existieren und passen):
```ts
import { describe, it, expect } from "vitest";
import type {
  EnforcementLevel,
  MatchCondition,
  KnowledgeFrontmatter,
  MarkdownEntry,
  NominationStatus,
  NominationRecord,
  AuditRecord,
  DailyRecord,
} from "../src/types";

describe("types", () => {
  it("allows constructing each shape", () => {
    const enforcement: EnforcementLevel = "hard";
    const match: MatchCondition = { tool: "Bash", pattern: "rm -rf /" };
    const kb: KnowledgeFrontmatter = {
      id: "k1",
      title: "No destructive rm",
      tags: ["safety"],
      enforcement,
      match,
      scope: "global",
      source: "manual",
      created: "2026-05-30",
    };
    const entry: MarkdownEntry<KnowledgeFrontmatter> = { frontmatter: kb, body: "Never run rm -rf /." };
    const status: NominationStatus = "nominated";
    const nom: NominationRecord = {
      id: "n1", status, type: "pattern", content: "x", created: "t", updated: "t",
    };
    const audit: AuditRecord = { id: "a1", ts: "t", kind: "verdict", data: { allow: true } };
    const daily: DailyRecord = { ts: "t", kind: "handoff", text: "done" };

    expect(entry.frontmatter.id).toBe("k1");
    expect(nom.status).toBe("nominated");
    expect(audit.kind).toBe("verdict");
    expect(daily.text).toBe("done");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/types.test.ts`
Expected: FAIL — Cannot find module `../src/types`.

- [ ] **Step 3: Write the types**

`src/types.ts`:
```ts
export type EnforcementLevel = "hard" | "soft";

export interface MatchCondition {
  /** Tool name the rule applies to, e.g. "Bash". */
  tool: string;
  /** Regex source tested against the serialized tool arguments. */
  pattern: string;
}

export interface KnowledgeFrontmatter {
  id: string;
  title: string;
  tags: string[];
  enforcement: EnforcementLevel;
  match?: MatchCondition;
  scope?: string;
  source?: string;
  created: string;
}

export interface MarkdownEntry<F = Record<string, unknown>> {
  frontmatter: F;
  body: string;
}

export type NominationStatus = "nominated" | "proposed" | "promoted" | "rejected";

export interface NominationRecord {
  id: string;
  status: NominationStatus;
  type: string;
  content: string;
  evidence?: string;
  created: string;
  updated: string;
}

export interface AuditRecord {
  id: string;
  ts: string;
  kind: string;
  data: Record<string, unknown>;
}

export interface DailyRecord {
  ts: string;
  session?: string;
  kind: string;
  text: string;
}
```

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/types.test.ts && npm run typecheck`
Expected: PASS — 1 test passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/types.ts tests/types.test.ts
git commit -m "feat: add shared memory types"
```

---

## Task 3: Pfad-Auflösung

**Files:**
- Create: `src/storage/paths.ts`
- Test: `tests/storage/paths.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/storage/paths.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/paths.test.ts`
Expected: FAIL — Cannot find module `../../src/storage/paths`.

- [ ] **Step 3: Write the implementation**

`src/storage/paths.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/paths.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/storage/paths.ts tests/storage/paths.test.ts
git commit -m "feat: add memory path resolution"
```

---

## Task 4: Frontmatter-Serialisierung

**Files:**
- Create: `src/storage/frontmatter.ts`
- Test: `tests/storage/frontmatter.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/storage/frontmatter.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { parseMarkdown, serializeMarkdown } from "../../src/storage/frontmatter";
import type { KnowledgeFrontmatter } from "../../src/types";

describe("frontmatter", () => {
  it("parses frontmatter and trims the body", () => {
    const raw = "---\ntitle: Hello\ntags:\n  - a\n---\n\nBody text\n";
    const entry = parseMarkdown<{ title: string; tags: string[] }>(raw);
    expect(entry.frontmatter.title).toBe("Hello");
    expect(entry.frontmatter.tags).toEqual(["a"]);
    expect(entry.body).toBe("Body text");
  });

  it("round-trips an entry without data loss", () => {
    const fm: KnowledgeFrontmatter = {
      id: "k1", title: "Rule", tags: ["x"], enforcement: "hard", created: "2026-05-30",
    };
    const serialized = serializeMarkdown({ frontmatter: fm, body: "Do the thing." });
    const reparsed = parseMarkdown<KnowledgeFrontmatter>(serialized);
    expect(reparsed.frontmatter).toEqual(fm);
    expect(reparsed.body).toBe("Do the thing.");
  });

  it("is deterministic for identical input", () => {
    const entry = { frontmatter: { id: "k1", title: "Rule" }, body: "b" };
    expect(serializeMarkdown(entry)).toBe(serializeMarkdown(entry));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/frontmatter.test.ts`
Expected: FAIL — Cannot find module `../../src/storage/frontmatter`.

- [ ] **Step 3: Write the implementation**

`src/storage/frontmatter.ts`:
```ts
import matter from "gray-matter";
import type { MarkdownEntry } from "../types";

export function parseMarkdown<F = Record<string, unknown>>(raw: string): MarkdownEntry<F> {
  const parsed = matter(raw);
  return { frontmatter: parsed.data as F, body: parsed.content.trim() };
}

export function serializeMarkdown<F extends object>(entry: MarkdownEntry<F>): string {
  return matter.stringify(entry.body, entry.frontmatter as Record<string, unknown>);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/frontmatter.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/storage/frontmatter.ts tests/storage/frontmatter.test.ts
git commit -m "feat: add deterministic frontmatter serialization"
```

---

## Task 5: Markdown-Store (CRUD/List)

**Files:**
- Create: `src/storage/markdownStore.ts`
- Test: `tests/storage/markdownStore.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/storage/markdownStore.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeEntry, readEntry, listEntries } from "../../src/storage/markdownStore";
import type { MarkdownEntry } from "../../src/types";

describe("markdownStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "mdstore-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("writes then reads an entry, creating parent dirs", async () => {
    const file = path.join(dir, "knowledge-base", "rule.md");
    const entry: MarkdownEntry = { frontmatter: { id: "k1", title: "R" }, body: "Body" };
    await writeEntry(file, entry);
    const read = await readEntry(file);
    expect(read.frontmatter).toEqual({ id: "k1", title: "R" });
    expect(read.body).toBe("Body");
  });

  it("lists .md files recursively, skipping non-md", async () => {
    await writeEntry(path.join(dir, "a.md"), { frontmatter: {}, body: "a" });
    await writeEntry(path.join(dir, "nested", "b.md"), { frontmatter: {}, body: "b" });
    await fs.writeFile(path.join(dir, "c.txt"), "ignore", "utf8");
    const files = await listEntries(dir);
    expect(files.sort()).toEqual([
      path.join(dir, "a.md"),
      path.join(dir, "nested", "b.md"),
    ]);
  });

  it("returns [] when listing a missing directory", async () => {
    const files = await listEntries(path.join(dir, "does-not-exist"));
    expect(files).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/markdownStore.test.ts`
Expected: FAIL — Cannot find module `../../src/storage/markdownStore`.

- [ ] **Step 3: Write the implementation**

`src/storage/markdownStore.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseMarkdown, serializeMarkdown } from "./frontmatter";
import type { MarkdownEntry } from "../types";

export async function writeEntry<F extends object>(
  filePath: string,
  entry: MarkdownEntry<F>,
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, serializeMarkdown(entry), "utf8");
}

export async function readEntry<F = Record<string, unknown>>(
  filePath: string,
): Promise<MarkdownEntry<F>> {
  const raw = await fs.readFile(filePath, "utf8");
  return parseMarkdown<F>(raw);
}

export async function listEntries(dir: string): Promise<string[]> {
  let dirents;
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  let out: string[] = [];
  for (const d of dirents) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      out = out.concat(await listEntries(full));
    } else if (d.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/markdownStore.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/storage/markdownStore.ts tests/storage/markdownStore.test.ts
git commit -m "feat: add markdown store CRUD and recursive listing"
```

---

## Task 6: JSONL-Store (Append/Read)

**Files:**
- Create: `src/storage/jsonlStore.ts`
- Test: `tests/storage/jsonlStore.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/storage/jsonlStore.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendJsonl, readJsonl } from "../../src/storage/jsonlStore";

describe("jsonlStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "jsonl-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("appends records and reads them back in order", async () => {
    const file = path.join(dir, "logs", "audit.jsonl");
    await appendJsonl(file, { id: "a1", kind: "verdict" });
    await appendJsonl(file, { id: "a2", kind: "failure" });
    const records = await readJsonl<{ id: string; kind: string }>(file);
    expect(records).toEqual([
      { id: "a1", kind: "verdict" },
      { id: "a2", kind: "failure" },
    ]);
  });

  it("returns [] for a missing file", async () => {
    const records = await readJsonl(path.join(dir, "missing.jsonl"));
    expect(records).toEqual([]);
  });

  it("ignores blank lines", async () => {
    const file = path.join(dir, "a.jsonl");
    await appendJsonl(file, { v: 1 });
    await fs.appendFile(file, "\n   \n", "utf8");
    const records = await readJsonl<{ v: number }>(file);
    expect(records).toEqual([{ v: 1 }]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/jsonlStore.test.ts`
Expected: FAIL — Cannot find module `../../src/storage/jsonlStore`.

- [ ] **Step 3: Write the implementation**

`src/storage/jsonlStore.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";

export async function appendJsonl(filePath: string, record: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, JSON.stringify(record) + "\n", "utf8");
}

export async function readJsonl<T = unknown>(filePath: string): Promise<T[]> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as T);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/jsonlStore.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/storage/jsonlStore.ts tests/storage/jsonlStore.test.ts
git commit -m "feat: add append-only jsonl store"
```

---

## Task 7: Config laden + Defaults

**Files:**
- Create: `src/storage/config.ts`
- Test: `tests/storage/config.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/storage/config.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, DEFAULT_CONFIG } from "../../src/storage/config";
import { configFile } from "../../src/storage/paths";

describe("config", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "cfg-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("returns defaults when config.json is missing", async () => {
    const cfg = await loadConfig(repo);
    expect(cfg).toEqual(DEFAULT_CONFIG);
    expect(cfg.autoPromote).toBe(false);
  });

  it("merges user overrides over defaults", async () => {
    const file = configFile(repo);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ autoPromote: true }), "utf8");
    const cfg = await loadConfig(repo);
    expect(cfg.autoPromote).toBe(true);
    expect(cfg.judge).toEqual(DEFAULT_CONFIG.judge);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/config.test.ts`
Expected: FAIL — Cannot find module `../../src/storage/config`.

- [ ] **Step 3: Write the implementation**

`src/storage/config.ts`:
```ts
import { promises as fs } from "node:fs";
import { configFile } from "./paths";

export interface MemoryConfig {
  /** When true, high-confidence proposals auto-promote without human confirmation. */
  autoPromote: boolean;
  judge: {
    trigger: "command" | "session-end" | "both";
  };
  search: {
    vectorBackend: "none" | "embedded" | "external" | "memory";
    embeddingProvider: "none" | "local" | "voyage";
  };
}

export const DEFAULT_CONFIG: MemoryConfig = {
  autoPromote: false,
  judge: { trigger: "both" },
  search: { vectorBackend: "none", embeddingProvider: "none" },
};

export async function loadConfig(repoRoot: string): Promise<MemoryConfig> {
  let raw: string;
  try {
    raw = await fs.readFile(configFile(repoRoot), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return DEFAULT_CONFIG;
    throw err;
  }
  return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<MemoryConfig>) };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/config.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Run the full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: PASS — all tests pass; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/storage/config.ts tests/storage/config.test.ts
git commit -m "feat: add config loading with defaults"
```

---

## Self-Review-Ergebnis (Plan 1)

- **Spec-Abdeckung (Abschnitt 4/5/12):** Speicher-Layout, alle Schichten-Formate (Markdown + JSONL), Config — abgedeckt. Vektor-Index ist gitignored (`.gitignore` in Task 1). MCP/Hooks/Installer/Lernen folgen in Plänen 2–5.
- **Platzhalter:** keine — jeder Schritt enthält vollständigen Code, Befehl und erwartete Ausgabe.
- **Typ-Konsistenz:** `MarkdownEntry`, `KnowledgeFrontmatter`, `*Record`-Typen aus Task 2 werden in Tasks 4–7 unverändert verwendet; Funktionsnamen (`writeEntry`/`readEntry`/`listEntries`, `appendJsonl`/`readJsonl`, `loadConfig`/`DEFAULT_CONFIG`, Pfad-Helfer) sind über Tests und Implementierung identisch.

---

## Roadmap: Folgepläne (werden bei Bedarf je einzeln ausdetailliert)

> Jeder Plan baut auf dem Storage-Layer auf und liefert für sich lauffähige, getestete Software.

**Plan 2 — MCP-Server-Kern + Suche (Tier 0).**
`@modelcontextprotocol/sdk` + `zod`. Tools: `memory_bootstrap`, `memory_search` (Tier-0 Keyword/FTS über Storage), `memory_get`, `memory_session_update`, `memory_daily_append`, `memory_audit`. Server-Instructions mit Pflicht-Direktive. Tier-1/2-Suche als steckbare Interfaces mit No-op-Fallback (graceful degradation). Stdio-Transport, integrationstestbar.

**Plan 3 — Installer-CLI.**
`npx claude-memory init|update|doctor|review`. Scaffoldet `.claude-memory/`, schreibt `config.json`, `.gitattributes` (`*.jsonl merge=union`), patcht `.claude/settings.json` (Hooks + MCP-Registrierung), patcht `CLAUDE.md`-Pflichtblock idempotent, setzt Agent-Preamble. Tests über temporäre Repos.

**Plan 4 — Hooks + Enforcement.**
Hook-Scripts (SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Stop/SubagentStop), die nur MCP-Tools aufrufen. `memory_check` wertet `match`-Bedingungen deterministisch aus → `deny` bei hard-rule-Treffer. Jeder Verdict ins Audit-Log. Unit-Tests für die Match-Engine, Hook-Smoke-Tests.

**Plan 5 — Lern-Pipeline.**
`memory_nominate` (PostToolUse-Signale → Queue), Status-Maschine `nominated→proposed→promoted/rejected`, `memory_propose`/`memory_promote`, `/memory-review`-Command. Judge als Claude-Code-Subagent (gewählt); MCP-self-drive als dokumentierte, abschaltbare Alternative. Dedup-/Konfliktprüfung gegen KB via `memory_search`.

**Offen für die jeweiligen Pläne (aus Spec Abschnitt 11/14):** Vektor-DB-Backend (Embedded-Datei / Externer Service / In-Memory), Embedding-Provider-Default (Lokales Modell / Voyage / konfigurierbar), genaue Auto-Promote-Schwellen, `config.json`-Vollschema, PostToolUse-Signalformat.
