# Multi-Layer Memory — Plan 5: Lern-Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Das Gedächtnis selbst-lernend machen: automatische Nominierung aus PostToolUse-Signalen, eine append-only Status-Maschine (`nominated→proposed→promoted/rejected`) mit Dedup gegen die KB, MCP-Tools für die Pipeline, ein `/memory-review`-Command, der einen Claude-Code-Subagent als Judge anleitet, sowie das Agent-Preamble für vollständige Verankerung.

**Architecture:** Nominierungen sind append-only JSONL; der jeweils letzte Datensatz pro `id` gewinnt (`reduceNominations`). `MemoryService` bekommt `nominate/listNominations/setStatus/reject/promote`; `promote` prüft per `memory_search` gegen die KB auf Duplikate, bevor es eine KB-Datei anlegt. Der Judge ist kein Server-Code, sondern ein `/memory-review`-Slash-Command, der die MCP-Tools nutzt (Subagent-getrieben, wie in der Spec gewählt). Der Installer legt Command-Template und Agent-Preamble idempotent ab.

**Tech Stack:** Node.js (ESM), TypeScript, Vitest, MCP-Tools aus Plan 2.

**Voraussetzung:** Plan 1–4 abgeschlossen.
**Spec:** `docs/superpowers/specs/2026-05-30-multi-layer-memory-design.md` (Abschnitte 5, 7, 8, 10).

---

## Datei-Struktur (dieser Plan)

| Datei | Verantwortung |
|-------|---------------|
| `src/memory/nominations.ts` | `reduceNominations` (latest-per-id) |
| `src/memory/service.ts` (modify) | `nominate/listNominations/setStatus/reject/promote` |
| `src/hooks/postToolUse.ts` | Signal → `nominate` |
| `src/mcp/tools.ts` (modify) | Tools `memory_nominate/list_nominations/promote/reject` |
| `src/cli/templates.ts` | Konstanten: Review-Command + Agent-Preamble |
| `src/cli/install-extras.ts` | `copyReviewCommand`, `patchAgentPreamble` |
| `src/cli/commands.ts` (modify) | `init` ruft die Extras |
| `tests/...` | Tests je Modul |

---

## Task 1: Nominierungen reduzieren (latest-per-id)

**Files:**
- Create: `src/memory/nominations.ts`
- Test: `tests/memory/nominations.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/nominations.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { reduceNominations } from "../../src/memory/nominations";
import type { NominationRecord } from "../../src/types";

function rec(id: string, status: NominationRecord["status"]): NominationRecord {
  return { id, status, type: "pattern", content: id, created: "t", updated: status };
}

describe("reduceNominations", () => {
  it("keeps the last record per id", () => {
    const result = reduceNominations([
      rec("a", "nominated"), rec("b", "nominated"), rec("a", "promoted"),
    ]);
    const byId = Object.fromEntries(result.map((r) => [r.id, r.status]));
    expect(byId).toEqual({ a: "promoted", b: "nominated" });
  });

  it("returns [] for no records", () => {
    expect(reduceNominations([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/nominations.test.ts`
Expected: FAIL — Cannot find module `../../src/memory/nominations`.

- [ ] **Step 3: Write the implementation**

`src/memory/nominations.ts`:
```ts
import type { NominationRecord } from "../types";

export function reduceNominations(records: NominationRecord[]): NominationRecord[] {
  const latest = new Map<string, NominationRecord>();
  for (const r of records) latest.set(r.id, r);
  return [...latest.values()];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/nominations.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/memory/nominations.ts tests/memory/nominations.test.ts
git commit -m "feat: add nomination latest-per-id reducer"
```

---

## Task 2: Service — nominate + listNominations

**Files:**
- Modify: `src/memory/service.ts`
- Test: `tests/memory/nominate.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/nominate.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";

describe("MemoryService nominate/list", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "nom-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("nominate stores a record retrievable via listNominations", async () => {
    const id = await svc.nominate({ type: "pattern", content: "Always pin versions" });
    const all = await svc.listNominations();
    expect(all.map((n) => n.id)).toContain(id);
    expect(all[0].status).toBe("nominated");
  });

  it("listNominations filters by status", async () => {
    await svc.nominate({ type: "pattern", content: "X" });
    expect(await svc.listNominations("promoted")).toEqual([]);
    expect((await svc.listNominations("nominated")).length).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/nominate.test.ts`
Expected: FAIL — `svc.nominate is not a function`.

- [ ] **Step 3: Write the implementation**

In `src/memory/service.ts`, extend the imports:
- Add `readJsonl` to the existing `../storage/jsonlStore` import: `import { appendJsonl, readJsonl } from "../storage/jsonlStore";`
- Add `nominationsFile` to the existing `../storage/paths` import.
- Add `NominationRecord, NominationStatus` to the existing `../types` import.
- Add new import: `import { reduceNominations } from "./nominations";`

Add these methods inside the `MemoryService` class (after `check`):
```ts
  async nominate(input: { type: string; content: string; evidence?: string }): Promise<string> {
    const now = new Date().toISOString();
    const rec: NominationRecord = {
      id: randomUUID(),
      status: "nominated",
      type: input.type,
      content: input.content,
      evidence: input.evidence,
      created: now,
      updated: now,
    };
    await appendJsonl(nominationsFile(this.repo), rec);
    return rec.id;
  }

  async listNominations(status?: NominationStatus): Promise<NominationRecord[]> {
    const all = reduceNominations(await readJsonl<NominationRecord>(nominationsFile(this.repo)));
    return status ? all.filter((n) => n.status === status) : all;
  }
```

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/memory/nominate.test.ts && npm run typecheck`
Expected: PASS — 2 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/memory/service.ts tests/memory/nominate.test.ts
git commit -m "feat: add nominate and listNominations to MemoryService"
```

---

## Task 3: Service — setStatus + reject

**Files:**
- Modify: `src/memory/service.ts`
- Test: `tests/memory/reject.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/reject.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";

describe("MemoryService setStatus/reject", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "rej-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("setStatus updates the latest status for an id", async () => {
    const id = await svc.nominate({ type: "pattern", content: "X" });
    await svc.setStatus(id, "proposed");
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("proposed");
  });

  it("reject marks the nomination rejected", async () => {
    const id = await svc.nominate({ type: "pattern", content: "X" });
    await svc.reject(id, "too trivial");
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("rejected");
  });

  it("setStatus throws on unknown id", async () => {
    await expect(svc.setStatus("nope", "proposed")).rejects.toThrow(/unknown nomination/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/reject.test.ts`
Expected: FAIL — `svc.setStatus is not a function`.

- [ ] **Step 3: Write the implementation**

Add these methods inside the `MemoryService` class (after `listNominations`):
```ts
  private async latestNomination(id: string): Promise<NominationRecord | undefined> {
    return (await this.listNominations()).find((n) => n.id === id);
  }

  async setStatus(id: string, status: NominationStatus): Promise<void> {
    const cur = await this.latestNomination(id);
    if (!cur) throw new Error(`unknown nomination ${id}`);
    await appendJsonl(nominationsFile(this.repo), {
      ...cur, status, updated: new Date().toISOString(),
    });
  }

  async reject(id: string, reason = ""): Promise<void> {
    await this.setStatus(id, "rejected");
    await this.audit({ kind: "nomination-rejected", data: { id, reason } });
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/reject.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/memory/service.ts tests/memory/reject.test.ts
git commit -m "feat: add nomination status transitions and reject"
```

---

## Task 4: Service — promote (mit Dedup)

**Files:**
- Modify: `src/memory/service.ts`
- Test: `tests/memory/promote.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/promote.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("MemoryService.promote", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "prom-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("creates a KB entry and marks the nomination promoted", async () => {
    const id = await svc.nominate({ type: "pattern", content: "Pin dependency versions in lockfiles" });
    const result = await svc.promote(id);
    expect(result.promoted).toBe(true);
    const entry = await svc.get(id);
    expect(entry?.body).toMatch(/Pin dependency versions/);
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("promoted");
  });

  it("refuses to promote a near-duplicate of an existing KB entry", async () => {
    await writeEntry(path.join(kbDir(repo), "existing.md"), {
      frontmatter: { id: "k-exist", title: "Caching", enforcement: "soft" },
      body: "enable prompt caching",
    });
    const id = await svc.nominate({ type: "pattern", content: "Caching: enable prompt caching" });
    const result = await svc.promote(id);
    expect(result.promoted).toBe(false);
    expect(result.duplicateOf).toBe("k-exist");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/promote.test.ts`
Expected: FAIL — `svc.promote is not a function`.

- [ ] **Step 3: Write the implementation**

Add a dedup threshold constant near the top of `src/memory/service.ts` (after imports):
```ts
const DEDUP_SCORE_THRESHOLD = 3;
```

Add this method inside the `MemoryService` class (after `reject`):
```ts
  async promote(id: string): Promise<{ promoted: boolean; path?: string; duplicateOf?: string }> {
    const cur = await this.latestNomination(id);
    if (!cur) throw new Error(`unknown nomination ${id}`);

    const hits = await this.search(cur.content, { layers: ["knowledge"], limit: 1 });
    if (hits.length > 0 && hits[0].score >= DEDUP_SCORE_THRESHOLD) {
      await this.audit({ kind: "nomination-duplicate", data: { id, duplicateOf: hits[0].id } });
      return { promoted: false, duplicateOf: hits[0].id };
    }

    const title = cur.content.split("\n")[0].slice(0, 80);
    const file = path.join(kbDir(this.repo), `${id}.md`);
    const frontmatter: KnowledgeFrontmatter = {
      id,
      title,
      tags: [cur.type],
      enforcement: "soft",
      source: "nomination",
      created: new Date().toISOString().slice(0, 10),
    };
    await writeEntry(file, { frontmatter, body: cur.content });
    await this.setStatus(id, "promoted");
    await this.audit({ kind: "nomination-promoted", data: { id, path: file } });
    return { promoted: true, path: file };
  }
```

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/memory/promote.test.ts && npm run typecheck`
Expected: PASS — 2 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/memory/service.ts tests/memory/promote.test.ts
git commit -m "feat: add nomination promotion with KB dedup"
```

---

## Task 5: PostToolUse-Hook (Auto-Nominierung)

**Files:**
- Create: `src/hooks/postToolUse.ts`
- Test: `tests/hooks/postToolUse.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/hooks/postToolUse.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runPostToolUse } from "../../src/hooks/postToolUse";
import { MemoryService } from "../../src/memory/service";

describe("runPostToolUse", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "post-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("nominates a failure candidate when the tool response has an error", async () => {
    const out = await runPostToolUse(svc, "Bash", { error: "command not found" });
    expect(out.nominated).toBe(true);
    const noms = await svc.listNominations("nominated");
    expect(noms[0].type).toBe("failure");
    expect(noms[0].content).toMatch(/command not found/);
  });

  it("does not nominate on a successful response", async () => {
    const out = await runPostToolUse(svc, "Bash", { stdout: "ok" });
    expect(out.nominated).toBe(false);
    expect(await svc.listNominations()).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/postToolUse.test.ts`
Expected: FAIL — Cannot find module `../../src/hooks/postToolUse`.

- [ ] **Step 3: Write the implementation**

`src/hooks/postToolUse.ts`:
```ts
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
```

> Note: `readHookInput` returns `HookInput` (Plan 4). Add `tool_response?: unknown;` to the `HookInput` interface in `src/hooks/io.ts` so `input.tool_response` typechecks.

- [ ] **Step 4: Add `tool_response` to HookInput**

In `src/hooks/io.ts`, add inside the `HookInput` interface:
```ts
  tool_response?: unknown;
```

- [ ] **Step 5: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/hooks/postToolUse.test.ts && npm run typecheck`
Expected: PASS — 2 tests passed; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/postToolUse.ts src/hooks/io.ts tests/hooks/postToolUse.test.ts
git commit -m "feat: add PostToolUse hook auto-nominating failures"
```

---

## Task 6: MCP-Tools für die Lern-Pipeline

**Files:**
- Modify: `src/mcp/tools.ts`
- Test: `tests/mcp/learning-tools.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/mcp/learning-tools.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeTools } from "../../src/mcp/tools";
import { MemoryService } from "../../src/memory/service";

describe("learning tools", () => {
  let repo: string;
  let tools: ReturnType<typeof makeTools>;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "lt-"));
    tools = makeTools(new MemoryService(repo));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  function tool(name: string) {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`missing tool ${name}`);
    return t;
  }

  it("exposes the learning tools", () => {
    const names = tools.map((t) => t.name);
    for (const n of ["memory_nominate", "memory_list_nominations", "memory_promote", "memory_reject"]) {
      expect(names).toContain(n);
    }
  });

  it("nominate then list then promote round-trips", async () => {
    const nomRes = await tool("memory_nominate").handler({ type: "pattern", content: "Use lockfiles" });
    const id = JSON.parse(nomRes.content[0].text).id;
    const listRes = await tool("memory_list_nominations").handler({});
    expect(listRes.content[0].text).toMatch(/Use lockfiles/);
    const promRes = await tool("memory_promote").handler({ id });
    expect(JSON.parse(promRes.content[0].text).promoted).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/mcp/learning-tools.test.ts`
Expected: FAIL — `expect(names).toContain("memory_nominate")` fails.

- [ ] **Step 3: Write the implementation**

In `src/mcp/tools.ts`, add the following four entries to the array returned by `makeTools` (before the closing `]`):
```ts
    {
      name: "memory_nominate",
      description: "Stage a candidate learning in the nominations queue.",
      inputSchema: { type: z.string(), content: z.string(), evidence: z.string().optional() },
      handler: async (args) => {
        const id = await service.nominate({ type: args.type, content: args.content, evidence: args.evidence });
        return text({ id });
      },
    },
    {
      name: "memory_list_nominations",
      description: "List nominations, optionally filtered by status (nominated|proposed|promoted|rejected).",
      inputSchema: { status: z.enum(["nominated", "proposed", "promoted", "rejected"]).optional() },
      handler: async (args) => text(await service.listNominations(args.status)),
    },
    {
      name: "memory_promote",
      description: "Promote a nomination into the knowledge base (skips near-duplicates).",
      inputSchema: { id: z.string() },
      handler: async (args) => text(await service.promote(args.id)),
    },
    {
      name: "memory_reject",
      description: "Reject a nomination with an optional reason.",
      inputSchema: { id: z.string(), reason: z.string().optional() },
      handler: async (args) => {
        await service.reject(args.id, args.reason);
        return text("ok");
      },
    },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/mcp/learning-tools.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/mcp/tools.ts tests/mcp/learning-tools.test.ts
git commit -m "feat: expose nominate/list/promote/reject MCP tools"
```

---

## Task 7: Review-Command-Template + Agent-Preamble (Konstanten)

**Files:**
- Create: `src/cli/templates.ts`
- Test: `tests/cli/templates.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/templates.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { MEMORY_REVIEW_COMMAND, AGENT_PREAMBLE } from "../../src/cli/templates";

describe("templates", () => {
  it("review command instructs the judge to use the MCP tools", () => {
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_list_nominations/);
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_promote/);
    expect(MEMORY_REVIEW_COMMAND).toMatch(/memory_reject/);
  });

  it("agent preamble states memory usage is mandatory", () => {
    expect(AGENT_PREAMBLE).toMatch(/memory_bootstrap/);
    expect(AGENT_PREAMBLE.toUpperCase()).toMatch(/MANDATORY/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/templates.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/templates`.

- [ ] **Step 3: Write the implementation**

`src/cli/templates.ts`:
```ts
export const MEMORY_REVIEW_COMMAND = `---
description: Review staged memory nominations and promote or reject them (the learning judge).
---

You are the **memory judge**. Quality-control the nominations pipeline.

1. Call \`memory_list_nominations\` with status \`nominated\` (and \`proposed\`).
2. For each candidate, judge: Is it important, general, non-trivial, and not already covered?
   Use \`memory_search\` to check for overlap with existing knowledge.
3. Decide:
   - Promote with \`memory_promote\` (id) — it skips near-duplicates automatically.
   - Reject with \`memory_reject\` (id, reason) for trivial, wrong, or duplicate candidates.
4. Keep the knowledge base to **important, confirmed** learnings only.

Report a short summary of promotions and rejections.
`;

export const AGENT_PREAMBLE = [
  "<!-- claude-memory:agent-preamble:start -->",
  "MEMORY IS MANDATORY: call `memory_bootstrap` at the start and `memory_search` before acting.",
  "Record findings with `memory_nominate`. Respect hard rules.",
  "<!-- claude-memory:agent-preamble:end -->",
].join("\n");
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cli/templates.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/templates.ts tests/cli/templates.test.ts
git commit -m "feat: add review command and agent preamble templates"
```

---

## Task 8: Extras installieren + in init verdrahten

**Files:**
- Create: `src/cli/install-extras.ts`
- Modify: `src/cli/commands.ts`
- Test: `tests/cli/install-extras.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/cli/install-extras.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { copyReviewCommand, patchAgentPreamble } from "../../src/cli/install-extras";
import { init } from "../../src/cli/commands";

describe("install extras", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "extras-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("copyReviewCommand writes .claude/commands/memory-review.md", async () => {
    await copyReviewCommand(repo);
    const content = await fs.readFile(path.join(repo, ".claude", "commands", "memory-review.md"), "utf8");
    expect(content).toMatch(/memory_promote/);
  });

  it("patchAgentPreamble idempotently injects the preamble into agent files", async () => {
    const agentFile = path.join(repo, ".claude", "agents", "reviewer.md");
    await fs.mkdir(path.dirname(agentFile), { recursive: true });
    await fs.writeFile(agentFile, "---\nname: reviewer\n---\nDo reviews.\n", "utf8");
    await patchAgentPreamble(repo);
    await patchAgentPreamble(repo);
    const content = await fs.readFile(agentFile, "utf8");
    expect(content).toMatch(/Do reviews\./);
    expect(content.match(/agent-preamble:start/g)?.length).toBe(1);
  });

  it("init also installs the review command", async () => {
    await init(repo);
    expect(await fs.stat(path.join(repo, ".claude", "commands", "memory-review.md"))).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/install-extras.test.ts`
Expected: FAIL — Cannot find module `../../src/cli/install-extras`.

- [ ] **Step 3: Write the implementation**

`src/cli/install-extras.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";
import { MEMORY_REVIEW_COMMAND, AGENT_PREAMBLE } from "./templates";

export async function copyReviewCommand(repo: string): Promise<void> {
  const file = path.join(repo, ".claude", "commands", "memory-review.md");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, MEMORY_REVIEW_COMMAND, "utf8");
}

export async function patchAgentPreamble(repo: string): Promise<void> {
  const dir = path.join(repo, ".claude", "agents");
  let files: string[];
  try {
    files = (await fs.readdir(dir)).filter((n) => n.endsWith(".md"));
  } catch {
    return; // no agents to patch
  }
  for (const name of files) {
    const file = path.join(dir, name);
    const content = await fs.readFile(file, "utf8");
    if (content.includes("agent-preamble:start")) continue;
    await fs.writeFile(file, content.trimEnd() + "\n\n" + AGENT_PREAMBLE + "\n", "utf8");
  }
}
```

In `src/cli/commands.ts`, add the import:
```ts
import { copyReviewCommand, patchAgentPreamble } from "./install-extras";
```
and extend `init` to call them (after `patchSettings(repo)`):
```ts
export async function init(repo: string): Promise<void> {
  await scaffold(repo);
  await patchClaudeMd(repo);
  await patchSettings(repo);
  await copyReviewCommand(repo);
  await patchAgentPreamble(repo);
}
```

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/cli/install-extras.test.ts && npm run typecheck`
Expected: PASS — 3 tests passed; typecheck exits 0.

- [ ] **Step 5: Run the full suite**

Run: `npm test && npm run typecheck`
Expected: PASS — all Plan 1–5 tests pass; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/cli/install-extras.ts src/cli/commands.ts tests/cli/install-extras.test.ts
git commit -m "feat: install review command and agent preamble during init"
```

---

## Self-Review-Ergebnis (Plan 5)

- **Spec-Abdeckung:** Nominations-Status-Maschine `nominated→proposed→promoted/rejected` (Abschnitt 5/8) ✓; Auto-Nominierung aus PostToolUse-Signal (Abschnitt 7) ✓; Dedup/Konfliktprüfung gegen KB vor Promotion (Abschnitt 8) ✓; Judge als Claude-Code-Subagent via `/memory-review`-Command, der die MCP-Tools nutzt (Abschnitt 8, gewählte Variante) ✓; Agent-Preamble für vollständige Verankerung (Abschnitt 10) ✓; Audit-Einträge bei promote/reject/duplicate (Abschnitt 8) ✓.
- **Auto-Promote-Schwelle:** Default konservativ — `promote` wird nur durch den menschlich/Judge-getriebenen `/memory-review`-Command ausgelöst, nicht automatisch (entspricht Spec-Default). Eine spätere Auto-Promote-Logik kann `config.autoPromote` (aus Plan 1) auswerten.
- **Platzhalter:** keine — vollständiger Code je Schritt.
- **Typ-Konsistenz:** `nominate/listNominations/setStatus/reject/promote`-Signaturen einheitlich über `service.ts`, `tools.ts`, Hooks und Tests; `NominationRecord`/`NominationStatus` aus Plan 1 unverändert; `reduceNominations` konsistent genutzt; `HookInput.tool_response` ergänzt; `init`-Erweiterung kompatibel mit Plan 3.

---

## Gesamt-Abschluss (nach Plan 5)

Nach Plan 5 ist das System funktional vollständig gegenüber Spec-Abschnitten 3–12. **Offen** bleiben die bewusst vertagten Implementierungs-Optionen aus Spec Abschnitt 11/14, die als eigene Folge-Pläne umgesetzt werden, sobald gewünscht:

- **Tier-1-Vektorsuche:** Backend (Embedded-Datei / Externer Service / In-Memory) + Embedding-Provider (Lokal / Voyage / konfigurierbar). Andockpunkt steht: ein `SearchProvider`, der dem `MemoryService`-Konstruktor injiziert wird (Plan 2), mit Fallback auf `KeywordProvider`.
- **Tier-2 agentische Suche:** Re-Ranking/Synthese über einen Claude-Code-Subagent (analog zum Judge-Command).
- **`build`-Pipeline & npm-Publish** des `claude-memory`-Pakets für die `npx`-Distribution.
