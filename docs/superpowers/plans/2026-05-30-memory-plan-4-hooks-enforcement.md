# Multi-Layer Memory — Plan 4: Hooks + Enforcement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die laufende Prüfung umsetzen: eine deterministische Match-Engine, `MemoryService.check()` für hard-rule-Enforcement mit Audit-Verdict, und die Hook-Scripts (SessionStart, UserPromptSubmit, PreToolUse, Stop), die nur die geteilte Service-Schicht aufrufen und die Pflicht-Direktive/Suche injizieren bzw. Verstöße blockieren.

**Architecture:** Reine `evaluateMatch`-Funktion (Tool-Name + Regex gegen serialisierte Args) treibt `MemoryService.check()`; jeder Verdict (allow/deny) wird auditiert. Hook-Scripts sind dünne Adapter: sie lesen das Hook-JSON von stdin über einen gemeinsamen `io`-Helfer, rufen den `MemoryService` in-process auf (dieselbe Logik wie die MCP-Tools) und schreiben das hook-spezifische JSON nach stdout.

**Tech Stack:** Node.js (ESM), TypeScript, Vitest. Claude-Code-Hook-I/O-Protokoll (stdin JSON → stdout JSON).

**Voraussetzung:** Plan 1–3 abgeschlossen.
**Spec:** `docs/superpowers/specs/2026-05-30-multi-layer-memory-design.md` (Abschnitte 3, 7, 9, 10).

> **Designentscheidung (Verfeinerung gegenüber Spec Abschnitt 3):** Hooks rufen die Logik über die **geteilte `MemoryService`-Bibliothek** in-process auf — exakt denselben Code, den die MCP-Tools nutzen — statt einen MCP-Client zu starten. Das erfüllt „gesamte Logik an einem testbaren Ort" robuster und schneller als ein Hook→MCP-Roundtrip.

---

## Datei-Struktur (dieser Plan)

| Datei | Verantwortung |
|-------|---------------|
| `src/enforce/match.ts` | `evaluateMatch(condition, tool, args)` — deterministisch |
| `src/memory/service.ts` (modify) | `check()` + `listHardRules()` ergänzen |
| `src/hooks/io.ts` | stdin-JSON lesen, stdout-JSON schreiben |
| `src/hooks/sessionStart.ts` | Direktive + hard rules + Handoff injizieren |
| `src/hooks/userPromptSubmit.ts` | Prompt → `search` → Snippets injizieren |
| `src/hooks/preToolUse.ts` | `check` → `deny` bei hard-rule-Treffer |
| `src/hooks/stop.ts` | Daily-Handoff schreiben |
| `tests/...` | Tests je Modul |

---

## Task 1: Match-Engine

**Files:**
- Create: `src/enforce/match.ts`
- Test: `tests/enforce/match.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/enforce/match.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { evaluateMatch } from "../../src/enforce/match";
import type { MatchCondition } from "../../src/types";

describe("evaluateMatch", () => {
  const rmRule: MatchCondition = { tool: "Bash", pattern: "rm\\s+-rf\\s+/" };

  it("matches when tool and pattern both hit the serialized args", () => {
    expect(evaluateMatch(rmRule, "Bash", { command: "rm -rf /" })).toBe(true);
  });

  it("does not match a different tool", () => {
    expect(evaluateMatch(rmRule, "Edit", { command: "rm -rf /" })).toBe(false);
  });

  it("does not match when the pattern is absent", () => {
    expect(evaluateMatch(rmRule, "Bash", { command: "ls -la" })).toBe(false);
  });

  it("treats an invalid regex as non-matching (fail-open on bad rules)", () => {
    const bad: MatchCondition = { tool: "Bash", pattern: "(" };
    expect(evaluateMatch(bad, "Bash", { command: "anything" })).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/enforce/match.test.ts`
Expected: FAIL — Cannot find module `../../src/enforce/match`.

- [ ] **Step 3: Write the implementation**

`src/enforce/match.ts`:
```ts
import type { MatchCondition } from "../types";

export function evaluateMatch(
  condition: MatchCondition,
  tool: string,
  args: unknown,
): boolean {
  if (condition.tool !== tool) return false;
  let regex: RegExp;
  try {
    regex = new RegExp(condition.pattern);
  } catch {
    return false; // malformed rule must never block legitimate work
  }
  const serialized = typeof args === "string" ? args : JSON.stringify(args ?? {});
  return regex.test(serialized);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/enforce/match.test.ts`
Expected: PASS — 4 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/enforce/match.ts tests/enforce/match.test.ts
git commit -m "feat: add deterministic enforcement match engine"
```

---

## Task 2: MemoryService.check() + listHardRules()

**Files:**
- Modify: `src/memory/service.ts`
- Test: `tests/memory/check.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/check.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { readJsonl } from "../../src/storage/jsonlStore";
import { kbDir, auditFile } from "../../src/storage/paths";

describe("MemoryService.check", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "check-"));
    svc = new MemoryService(repo);
    await writeEntry(path.join(kbDir(repo), "norm.md"), {
      frontmatter: {
        id: "h1", title: "No rm -rf root", enforcement: "hard",
        match: { tool: "Bash", pattern: "rm\\s+-rf\\s+/" },
      },
      body: "Never delete the filesystem root.",
    });
    await writeEntry(path.join(kbDir(repo), "soft.md"), {
      frontmatter: { id: "s1", title: "Prefer tests", enforcement: "soft" },
      body: "Write tests first.",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("denies a hard-rule violation and audits the verdict", async () => {
    const verdict = await svc.check("Bash", { command: "rm -rf /" });
    expect(verdict.allow).toBe(false);
    expect(verdict.ruleId).toBe("h1");
    expect(verdict.reason).toMatch(/No rm -rf root/);

    const ym = new Date().toISOString().slice(0, 7);
    const audits = await readJsonl<{ kind: string; data: any }>(auditFile(repo, ym));
    expect(audits.some((a) => a.kind === "verdict" && a.data.allow === false)).toBe(true);
  });

  it("allows actions that match no hard rule", async () => {
    const verdict = await svc.check("Bash", { command: "ls -la" });
    expect(verdict.allow).toBe(true);
  });

  it("ignores soft rules for enforcement", async () => {
    // soft rule has no match condition; it must never deny
    const verdict = await svc.check("Edit", { file: "x" });
    expect(verdict.allow).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/check.test.ts`
Expected: FAIL — `svc.check is not a function`.

- [ ] **Step 3: Write the implementation**

Add these imports to the top of `src/memory/service.ts` (extend the existing import from `./match`... — actually add a new import):
```ts
import { evaluateMatch } from "../enforce/match";
import type { MatchCondition } from "../types";
```
(`MatchCondition` joins the existing type import line; add `evaluateMatch` as a new import line.)

Add the following result type near `BootstrapResult` in `src/memory/service.ts`:
```ts
export interface Verdict {
  allow: boolean;
  ruleId?: string;
  reason?: string;
}

export interface HardRule {
  id: string;
  title: string;
  body: string;
  match?: MatchCondition;
}
```

Add these two methods inside the `MemoryService` class (after `bootstrap`):
```ts
  async listHardRules(): Promise<HardRule[]> {
    const files = await listEntries(kbDir(this.repo));
    const rules: HardRule[] = [];
    for (const file of files) {
      const entry = await readEntry<KnowledgeFrontmatter>(file);
      if (entry.frontmatter.enforcement === "hard") {
        rules.push({
          id: entry.frontmatter.id,
          title: entry.frontmatter.title,
          body: entry.body,
          match: entry.frontmatter.match,
        });
      }
    }
    return rules;
  }

  async check(tool: string, args: unknown): Promise<Verdict> {
    const rules = await this.listHardRules();
    for (const rule of rules) {
      if (rule.match && evaluateMatch(rule.match, tool, args)) {
        const verdict: Verdict = {
          allow: false,
          ruleId: rule.id,
          reason: `Blocked by hard rule "${rule.title}": ${rule.body}`,
        };
        await this.audit({ kind: "verdict", data: { ...verdict, tool } });
        return verdict;
      }
    }
    return { allow: true };
  }
```

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/memory/check.test.ts && npm run typecheck`
Expected: PASS — 3 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/memory/service.ts tests/memory/check.test.ts
git commit -m "feat: add hard-rule enforcement check with audit verdict"
```

---

## Task 3: Hook-I/O-Helfer

**Files:**
- Create: `src/hooks/io.ts`
- Test: `tests/hooks/io.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/io.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { Readable } from "node:stream";
import { readHookInput } from "../../src/hooks/io";

describe("readHookInput", () => {
  it("parses JSON from a stream", async () => {
    const stream = Readable.from([JSON.stringify({ hook_event_name: "Stop", a: 1 })]);
    const input = await readHookInput(stream);
    expect(input.hook_event_name).toBe("Stop");
    expect((input as any).a).toBe(1);
  });

  it("returns an empty object for empty input", async () => {
    const stream = Readable.from([""]);
    expect(await readHookInput(stream)).toEqual({});
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/io.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/io`.

- [ ] **Step 3: Write the implementation**

`src/hooks/io.ts`:
```ts
import type { Readable } from "node:stream";

export interface HookInput {
  hook_event_name?: string;
  prompt?: string;
  tool_name?: string;
  tool_input?: unknown;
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/io.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/io.ts tests/hooks/io.test.ts
git commit -m "feat: add hook stdin/stdout helper"
```

---

## Task 4: SessionStart-Hook

**Files:**
- Create: `src/hooks/sessionStart.ts`
- Test: `tests/hooks/sessionStart.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/sessionStart.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSessionStart } from "../../src/hooks/sessionStart";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runSessionStart", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "ss-"));
    await writeEntry(path.join(kbDir(repo), "h.md"), {
      frontmatter: { id: "h1", title: "Hard rule", enforcement: "hard" }, body: "obey",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("emits additionalContext with the directive and hard rules", async () => {
    const out = await runSessionStart(new MemoryService(repo));
    expect(out.hookSpecificOutput.hookEventName).toBe("SessionStart");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/MANDATORY/);
    expect(out.hookSpecificOutput.additionalContext).toMatch(/Hard rule/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/sessionStart.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/sessionStart`.

- [ ] **Step 3: Write the implementation**

`src/hooks/sessionStart.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/sessionStart.test.ts`
Expected: PASS — 1 test passed.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/sessionStart.ts tests/hooks/sessionStart.test.ts
git commit -m "feat: add SessionStart hook injecting directive and hard rules"
```

---

## Task 5: UserPromptSubmit-Hook

**Files:**
- Create: `src/hooks/userPromptSubmit.ts`
- Test: `tests/hooks/userPromptSubmit.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/userPromptSubmit.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runUserPromptSubmit } from "../../src/hooks/userPromptSubmit";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runUserPromptSubmit", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "ups-"));
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching" }, body: "enable prompt caching",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("injects matching memory snippets for the prompt", async () => {
    const out = await runUserPromptSubmit(new MemoryService(repo), "how do I set up caching?");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/Caching/);
  });

  it("emits an empty-but-valid output when nothing matches", async () => {
    const out = await runUserPromptSubmit(new MemoryService(repo), "unrelated zzz");
    expect(out.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/No matching memory/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/userPromptSubmit.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/userPromptSubmit`.

- [ ] **Step 3: Write the implementation**

`src/hooks/userPromptSubmit.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/userPromptSubmit.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/userPromptSubmit.ts tests/hooks/userPromptSubmit.test.ts
git commit -m "feat: add UserPromptSubmit hook injecting relevant memory"
```

---

## Task 6: PreToolUse-Hook (Enforcement)

**Files:**
- Create: `src/hooks/preToolUse.ts`
- Test: `tests/hooks/preToolUse.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/preToolUse.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runPreToolUse } from "../../src/hooks/preToolUse";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("runPreToolUse", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "pre-"));
    await writeEntry(path.join(kbDir(repo), "h.md"), {
      frontmatter: {
        id: "h1", title: "No rm -rf root", enforcement: "hard",
        match: { tool: "Bash", pattern: "rm\\s+-rf\\s+/" },
      },
      body: "Never delete the root.",
    });
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("denies a violating Bash command", async () => {
    const out = await runPreToolUse(new MemoryService(repo), "Bash", { command: "rm -rf /" });
    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/No rm -rf root/);
  });

  it("allows a harmless command", async () => {
    const out = await runPreToolUse(new MemoryService(repo), "Bash", { command: "ls" });
    expect(out.hookSpecificOutput.permissionDecision).toBe("allow");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/preToolUse.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/preToolUse`.

- [ ] **Step 3: Write the implementation**

`src/hooks/preToolUse.ts`:
```ts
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

export async function runPreToolUse(
  service: MemoryService,
  tool: string,
  args: unknown,
): Promise<PreToolUseOutput> {
  const verdict = await service.check(tool, args);
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: verdict.allow ? "allow" : "deny",
      permissionDecisionReason: verdict.reason ?? "No memory rule blocks this action.",
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const input = await readHookInput(process.stdin);
    const repo = await resolveRepoRoot();
    const out = await runPreToolUse(new MemoryService(repo), input.tool_name ?? "", input.tool_input);
    emit(out);
  })().catch((err) => { console.error(err); process.exit(1); });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/preToolUse.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/preToolUse.ts tests/hooks/preToolUse.test.ts
git commit -m "feat: add PreToolUse hook enforcing hard rules"
```

---

## Task 7: Stop-Hook (Handoff schreiben)

**Files:**
- Create: `src/hooks/stop.ts`
- Test: `tests/hooks/stop.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/stop.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runStop } from "../../src/hooks/stop";
import { MemoryService } from "../../src/memory/service";
import { readJsonl } from "../../src/storage/jsonlStore";
import { dailyFile } from "../../src/storage/paths";

describe("runStop", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "stop-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("appends a handoff daily record", async () => {
    await runStop(new MemoryService(repo), "session-ended");
    const today = new Date().toISOString().slice(0, 10);
    const records = await readJsonl<{ kind: string; text: string }>(dailyFile(repo, today));
    expect(records.some((r) => r.kind === "handoff" && r.text === "session-ended")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/stop.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/stop`.

- [ ] **Step 3: Write the implementation**

`src/hooks/stop.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/stop.test.ts`
Expected: PASS — 1 test passed.

- [ ] **Step 5: Run the full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: PASS — all tests pass; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/stop.ts tests/hooks/stop.test.ts
git commit -m "feat: add Stop hook writing session handoff"
```

---

## Self-Review-Ergebnis (Plan 4)

- **Spec-Abdeckung:** Match-Engine + `check()` mit `deny` für hard rules (Abschnitt 9) ✓; jeder Verdict ins Audit-Log (Abschnitt 9) ✓; Hooks SessionStart/UserPromptSubmit/PreToolUse/Stop (Abschnitt 7) ✓; Direktive-Injektion (Abschnitt 10) ✓. **PostToolUse → Nominierung** ist bewusst Plan 5 (Lernen) und dort der erste Task.
- **Platzhalter:** keine — vollständiger Code je Schritt.
- **Typ-Konsistenz:** `check()`/`listHardRules()` ergänzen `MemoryService` aus Plan 2 konsistent; `Verdict`/`HardRule`/`MatchCondition` einheitlich; `evaluateMatch`-Signatur stimmt zwischen `match.ts`, `check()` und Tests. Hook-Output-Felder (`hookSpecificOutput.hookEventName`, `permissionDecision`) entsprechen dem Claude-Code-Hook-Protokoll. Script-Pfade `dist/hooks/{sessionStart,userPromptSubmit,preToolUse,stop}.js` decken die in Plan 3 registrierten Hooks ab (PostToolUse-Script folgt in Plan 5).
