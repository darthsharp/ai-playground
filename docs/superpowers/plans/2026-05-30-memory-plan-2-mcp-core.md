# Multi-Layer Memory — Plan 2: MCP-Server-Kern + Suche (Tier 0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Einen lauffähigen MCP-Server bereitstellen, der über den Storage-Layer (Plan 1) liest/schreibt und die Kern-Tools `memory_bootstrap`, `memory_search` (Tier-0 Keyword), `memory_get`, `memory_session_update`, `memory_daily_append`, `memory_audit` anbietet — inklusive Pflicht-Direktive als Server-Instructions und steckbarer Such-Schnittstelle für spätere Tiers.

**Architecture:** Eine zentrale `MemoryService`-Klasse kapselt alle Operationen über dem Storage-Layer. MCP-Tool-Handler sind reine Funktionen (`makeTools`), die `MemoryService` aufrufen und damit isoliert testbar bleiben; `server.ts` registriert sie nur. Suche läuft über eine `SearchProvider`-Schnittstelle mit `KeywordProvider` (Tier 0) als Default; Tier 1/2 werden in späteren Plänen injiziert (graceful degradation).

**Tech Stack:** Node.js (ESM), TypeScript, Vitest, `@modelcontextprotocol/sdk`, `zod`.

**Voraussetzung:** Plan 1 abgeschlossen (Storage-Layer + Typen vorhanden).
**Spec:** `docs/superpowers/specs/2026-05-30-multi-layer-memory-design.md` (Abschnitte 3, 6, 10, 11).

---

## Datei-Struktur (dieser Plan)

| Datei | Verantwortung |
|-------|---------------|
| `src/repo.ts` | Repo-Root auflösen (walk-up nach `.claude-memory`/`.git`) |
| `src/memory/directive.ts` | Pflicht-Direktiv-Text (für Instructions + Hooks) |
| `src/memory/docs.ts` | Schichten in durchsuchbare `SearchDoc[]` einsammeln |
| `src/search/types.ts` | `SearchHit`, `SearchProvider`-Schnittstelle |
| `src/search/keyword.ts` | Tier-0 Keyword-Scoring + `KeywordProvider` |
| `src/memory/service.ts` | `MemoryService` — bootstrap/search/get/sessionUpdate/dailyAppend/audit |
| `src/mcp/tools.ts` | `makeTools(service)` — Tool-Definitionen + Handler |
| `src/mcp/server.ts` | MCP-Server bauen, Tools registrieren, Instructions setzen |
| `src/mcp/main.ts` | Entry-Point (stdio-Transport) |

---

## Task 1: MCP-SDK + zod als Abhängigkeiten

**Files:**
- Modify: `package.json`
- Test: `tests/mcp/deps.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/mcp/deps.test.ts`:
```ts
import { describe, it, expect } from "vitest";

describe("mcp deps", () => {
  it("can import the MCP server SDK and zod", async () => {
    const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
    const { z } = await import("zod");
    expect(typeof McpServer).toBe("function");
    expect(typeof z.object).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/mcp/deps.test.ts`
Expected: FAIL — cannot find package `@modelcontextprotocol/sdk`.

- [ ] **Step 3: Add dependencies**

Edit `package.json` `"dependencies"` to add:
```json
    "@modelcontextprotocol/sdk": "^1.17.0",
    "gray-matter": "^4.0.3",
    "zod": "^3.23.8"
```

- [ ] **Step 4: Install**

Run: `npm install`
Expected: packages added, no errors.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/mcp/deps.test.ts`
Expected: PASS — 1 test passed.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tests/mcp/deps.test.ts
git commit -m "chore: add MCP SDK and zod dependencies"
```

---

## Task 2: Repo-Root-Auflösung

**Files:**
- Create: `src/repo.ts`
- Test: `tests/repo.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/repo.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRepoRoot } from "../src/repo";

describe("resolveRepoRoot", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "repo-"));
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("walks up to the directory containing .claude-memory", async () => {
    await fs.mkdir(path.join(root, ".claude-memory"), { recursive: true });
    const nested = path.join(root, "a", "b");
    await fs.mkdir(nested, { recursive: true });
    expect(await resolveRepoRoot(nested)).toBe(root);
  });

  it("falls back to the start dir when nothing is found", async () => {
    const nested = path.join(root, "x");
    await fs.mkdir(nested, { recursive: true });
    expect(await resolveRepoRoot(nested)).toBe(nested);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/repo.test.ts`
Expected: FAIL — Cannot find module `../src/repo`.

- [ ] **Step 3: Write the implementation**

`src/repo.ts`:
```ts
import { promises as fs } from "node:fs";
import path from "node:path";

async function hasMarker(dir: string): Promise<boolean> {
  for (const marker of [".claude-memory", ".git"]) {
    try {
      await fs.stat(path.join(dir, marker));
      return true;
    } catch {
      // keep looking
    }
  }
  return false;
}

export async function resolveRepoRoot(start: string = process.cwd()): Promise<string> {
  let dir = path.resolve(start);
  while (true) {
    if (await hasMarker(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start);
    dir = parent;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/repo.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/repo.ts tests/repo.test.ts
git commit -m "feat: add repo root resolution"
```

---

## Task 3: Pflicht-Direktive (konstanter Text)

**Files:**
- Create: `src/memory/directive.ts`
- Test: `tests/memory/directive.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/directive.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { MEMORY_DIRECTIVE } from "../../src/memory/directive";

describe("MEMORY_DIRECTIVE", () => {
  it("states the tools and that usage is mandatory", () => {
    expect(MEMORY_DIRECTIVE).toMatch(/memory_search/);
    expect(MEMORY_DIRECTIVE).toMatch(/memory_bootstrap/);
    expect(MEMORY_DIRECTIVE.toLowerCase()).toMatch(/mandatory|must|zwingend|pflicht/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/directive.test.ts`
Expected: FAIL — Cannot find module `../../src/memory/directive`.

- [ ] **Step 3: Write the implementation**

`src/memory/directive.ts`:
```ts
export const MEMORY_DIRECTIVE = [
  "MEMORY IS MANDATORY. This repository has a multi-layer memory.",
  "At the start of every task you MUST call `memory_bootstrap` for hard rules and the latest handoff.",
  "Before acting on a topic you MUST call `memory_search` to retrieve relevant knowledge granularly —",
  "never assume the knowledge base is empty.",
  "Record progress with `memory_session_update` and `memory_daily_append`.",
  "Hard rules are enforced; soft rules are advisory. Do not bypass the memory.",
].join(" ");
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/directive.test.ts`
Expected: PASS — 1 test passed.

- [ ] **Step 5: Commit**

```bash
git add src/memory/directive.ts tests/memory/directive.test.ts
git commit -m "feat: add mandatory memory directive text"
```

---

## Task 4: Dokumente einsammeln (SearchDoc)

**Files:**
- Create: `src/memory/docs.ts`
- Test: `tests/memory/docs.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/docs.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { collectDocs } from "../../src/memory/docs";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir, agentDir, sessionFile } from "../../src/storage/paths";

describe("collectDocs", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "docs-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("collects KB, agent and session entries with id/title/layer", async () => {
    await writeEntry(path.join(kbDir(repo), "rule.md"), {
      frontmatter: { id: "k1", title: "KB Rule" }, body: "kb body",
    });
    await writeEntry(path.join(agentDir(repo, "judge"), "note.md"), {
      frontmatter: { id: "a1", title: "Agent Note" }, body: "agent body",
    });
    await writeEntry(sessionFile(repo, "main"), {
      frontmatter: { title: "Session main" }, body: "session body",
    });

    const docs = await collectDocs(repo);
    const byLayer = Object.fromEntries(docs.map((d) => [d.layer + ":" + d.id, d]));

    expect(byLayer["knowledge:k1"].title).toBe("KB Rule");
    expect(byLayer["agent:a1"].text).toBe("agent body");
    // session entry without frontmatter id falls back to filename
    expect(docs.find((d) => d.layer === "session")?.id).toBe("main");
  });

  it("returns [] for an empty repo", async () => {
    expect(await collectDocs(repo)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/docs.test.ts`
Expected: FAIL — Cannot find module `../../src/memory/docs`.

- [ ] **Step 3: Write the implementation**

`src/memory/docs.ts`:
```ts
import path from "node:path";
import { listEntries, readEntry } from "../storage/markdownStore";
import { memoryRoot } from "../storage/paths";

export type DocLayer = "knowledge" | "agent" | "session";

export interface SearchDoc {
  id: string;
  layer: DocLayer;
  title: string;
  text: string;
  path: string;
}

interface LayerSpec {
  layer: DocLayer;
  dir: string;
}

async function docsForLayer(spec: LayerSpec): Promise<SearchDoc[]> {
  const files = await listEntries(spec.dir);
  const docs: SearchDoc[] = [];
  for (const file of files) {
    const entry = await readEntry(file);
    const fm = entry.frontmatter as { id?: string; title?: string };
    const base = path.basename(file, ".md");
    docs.push({
      id: fm.id ?? base,
      layer: spec.layer,
      title: fm.title ?? base,
      text: entry.body,
      path: file,
    });
  }
  return docs;
}

export async function collectDocs(repo: string): Promise<SearchDoc[]> {
  const root = memoryRoot(repo);
  const specs: LayerSpec[] = [
    { layer: "knowledge", dir: path.join(root, "knowledge-base") },
    { layer: "agent", dir: path.join(root, "agents") },
    { layer: "session", dir: path.join(root, "sessions") },
  ];
  const all = await Promise.all(specs.map(docsForLayer));
  return all.flat();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/docs.test.ts`
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/memory/docs.ts tests/memory/docs.test.ts
git commit -m "feat: collect memory layers into search docs"
```

---

## Task 5: Such-Schnittstelle + Tier-0 Keyword-Provider

**Files:**
- Create: `src/search/types.ts`
- Create: `src/search/keyword.ts`
- Test: `tests/search/keyword.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/search/keyword.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { KeywordProvider } from "../../src/search/keyword";
import type { SearchDoc } from "../../src/memory/docs";

const docs: SearchDoc[] = [
  { id: "1", layer: "knowledge", title: "Database migrations", text: "run migrations carefully", path: "/1.md" },
  { id: "2", layer: "agent", title: "Logging", text: "use structured logging everywhere", path: "/2.md" },
  { id: "3", layer: "session", title: "Misc", text: "nothing relevant here", path: "/3.md" },
];

describe("KeywordProvider", () => {
  const provider = new KeywordProvider();

  it("ranks title matches above body matches and excludes zero-score docs", async () => {
    const hits = await provider.search("logging", docs, 10);
    expect(hits.map((h) => h.id)).toEqual(["2"]);
    expect(hits[0].title).toBe("Logging");
    expect(hits[0].snippet.length).toBeGreaterThan(0);
  });

  it("respects the limit", async () => {
    const hits = await provider.search("migrations logging", docs, 1);
    expect(hits).toHaveLength(1);
  });

  it("returns [] when nothing matches", async () => {
    expect(await provider.search("zzz", docs, 10)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/search/keyword.test.ts`
Expected: FAIL — Cannot find module `../../src/search/keyword`.

- [ ] **Step 3: Write the implementations**

`src/search/types.ts`:
```ts
import type { SearchDoc, DocLayer } from "../memory/docs";

export interface SearchHit {
  id: string;
  layer: DocLayer;
  title: string;
  snippet: string;
  score: number;
  path: string;
}

export interface SearchProvider {
  search(query: string, docs: SearchDoc[], limit: number): Promise<SearchHit[]>;
}
```

`src/search/keyword.ts`:
```ts
import type { SearchDoc } from "../memory/docs";
import type { SearchHit, SearchProvider } from "./types";

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function count(terms: string[], term: string): number {
  let n = 0;
  for (const t of terms) if (t === term) n += 1;
  return n;
}

export function scoreDoc(queryTerms: string[], doc: SearchDoc): number {
  const titleTerms = tokenize(doc.title);
  const bodyTerms = tokenize(doc.text);
  let score = 0;
  for (const q of queryTerms) {
    score += count(titleTerms, q) * 3;
    score += count(bodyTerms, q);
  }
  return score;
}

function snippet(doc: SearchDoc): string {
  const trimmed = doc.text.replace(/\s+/g, " ").trim();
  return trimmed.length > 200 ? trimmed.slice(0, 197) + "..." : trimmed;
}

export class KeywordProvider implements SearchProvider {
  async search(query: string, docs: SearchDoc[], limit: number): Promise<SearchHit[]> {
    const queryTerms = tokenize(query);
    return docs
      .map((doc) => ({ doc, score: scoreDoc(queryTerms, doc) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ doc, score }) => ({
        id: doc.id,
        layer: doc.layer,
        title: doc.title,
        snippet: snippet(doc),
        score,
        path: doc.path,
      }));
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/search/keyword.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/search/types.ts src/search/keyword.ts tests/search/keyword.test.ts
git commit -m "feat: add tier-0 keyword search provider"
```

---

## Task 6: MemoryService

**Files:**
- Create: `src/memory/service.ts`
- Test: `tests/memory/service.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/memory/service.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { readJsonl } from "../../src/storage/jsonlStore";
import { kbDir, sessionFile, nominationsFile } from "../../src/storage/paths";
import { readEntry } from "../../src/storage/markdownStore";

describe("MemoryService", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "svc-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("bootstrap returns the directive and only hard rules", async () => {
    await writeEntry(path.join(kbDir(repo), "hard.md"), {
      frontmatter: { id: "h1", title: "Hard", enforcement: "hard" }, body: "do it",
    });
    await writeEntry(path.join(kbDir(repo), "soft.md"), {
      frontmatter: { id: "s1", title: "Soft", enforcement: "soft" }, body: "maybe",
    });
    const boot = await svc.bootstrap();
    expect(boot.directive).toMatch(/memory_bootstrap/);
    expect(boot.hardRules.map((r) => r.id)).toEqual(["h1"]);
  });

  it("search returns granular hits", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching strategy" }, body: "use prompt caching",
    });
    const hits = await svc.search("caching");
    expect(hits[0].id).toBe("k1");
  });

  it("get returns the full entry by id, or null", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "T" }, body: "full body",
    });
    const entry = await svc.get("k1");
    expect(entry?.body).toBe("full body");
    expect(await svc.get("missing")).toBeNull();
  });

  it("sessionUpdate writes a session markdown file", async () => {
    await svc.sessionUpdate("main", { focus: "ship plan 2", tasks: ["t1"], openQuestions: ["q1"] });
    const entry = await readEntry(sessionFile(repo, "main"));
    expect(entry.body).toMatch(/ship plan 2/);
    expect(entry.body).toMatch(/t1/);
    expect(entry.body).toMatch(/q1/);
  });

  it("dailyAppend and audit append jsonl records", async () => {
    await svc.dailyAppend({ kind: "handoff", text: "done for today" });
    await svc.audit({ kind: "verdict", data: { allow: true } });
    const audits = await readJsonl(path.join(repo, ".claude-memory", "audit",
      `${new Date().toISOString().slice(0, 7)}.jsonl`));
    expect(audits.length).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/service.test.ts`
Expected: FAIL — Cannot find module `../../src/memory/service`.

- [ ] **Step 3: Write the implementation**

`src/memory/service.ts`:
```ts
import path from "node:path";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { collectDocs } from "./docs";
import { MEMORY_DIRECTIVE } from "./directive";
import { KeywordProvider } from "../search/keyword";
import type { SearchProvider, SearchHit } from "../search/types";
import { readEntry, writeEntry, listEntries } from "../storage/markdownStore";
import { appendJsonl } from "../storage/jsonlStore";
import {
  kbDir, sessionFile, dailyFile, auditFile, memoryRoot,
} from "../storage/paths";
import type { MarkdownEntry, KnowledgeFrontmatter, DailyRecord, AuditRecord } from "../types";

export interface BootstrapResult {
  directive: string;
  hardRules: Array<{ id: string; title: string; body: string }>;
  lastHandoff?: string;
}

export interface SessionData {
  focus: string;
  tasks: string[];
  openQuestions: string[];
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
function yearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export class MemoryService {
  constructor(
    private readonly repo: string,
    private readonly provider: SearchProvider = new KeywordProvider(),
  ) {}

  async bootstrap(): Promise<BootstrapResult> {
    const files = await listEntries(kbDir(this.repo));
    const hardRules: BootstrapResult["hardRules"] = [];
    for (const file of files) {
      const entry = await readEntry<KnowledgeFrontmatter>(file);
      if (entry.frontmatter.enforcement === "hard") {
        hardRules.push({
          id: entry.frontmatter.id,
          title: entry.frontmatter.title,
          body: entry.body,
        });
      }
    }
    return { directive: MEMORY_DIRECTIVE, hardRules, lastHandoff: await this.lastHandoff() };
  }

  private async lastHandoff(): Promise<string | undefined> {
    const dir = path.join(memoryRoot(this.repo), "daily");
    let names: string[];
    try {
      names = (await fs.readdir(dir)).filter((n) => n.endsWith(".jsonl")).sort();
    } catch {
      return undefined;
    }
    for (const name of names.reverse()) {
      const raw = await fs.readFile(path.join(dir, name), "utf8");
      const records = raw.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as DailyRecord);
      const handoff = [...records].reverse().find((r) => r.kind === "handoff");
      if (handoff) return handoff.text;
    }
    return undefined;
  }

  async search(query: string, opts: { layers?: string[]; limit?: number } = {}): Promise<SearchHit[]> {
    let docs = await collectDocs(this.repo);
    if (opts.layers && opts.layers.length > 0) {
      docs = docs.filter((d) => opts.layers!.includes(d.layer));
    }
    return this.provider.search(query, docs, opts.limit ?? 8);
  }

  async get(id: string): Promise<MarkdownEntry | null> {
    const docs = await collectDocs(this.repo);
    const match = docs.find((d) => d.id === id);
    if (!match) return null;
    return readEntry(match.path);
  }

  async sessionUpdate(sessionId: string, data: SessionData): Promise<void> {
    const body = [
      `## Focus`, data.focus, ``,
      `## Tasks`, ...data.tasks.map((t) => `- ${t}`), ``,
      `## Open Questions`, ...data.openQuestions.map((q) => `- ${q}`),
    ].join("\n");
    const entry: MarkdownEntry<{ session: string; updated: string }> = {
      frontmatter: { session: sessionId, updated: new Date().toISOString() },
      body,
    };
    await writeEntry(sessionFile(this.repo, sessionId), entry);
  }

  async dailyAppend(record: Omit<DailyRecord, "ts">): Promise<void> {
    const full: DailyRecord = { ts: new Date().toISOString(), ...record };
    await appendJsonl(dailyFile(this.repo, todayIso()), full);
  }

  async audit(record: Omit<AuditRecord, "id" | "ts">): Promise<void> {
    const full: AuditRecord = { id: randomUUID(), ts: new Date().toISOString(), ...record };
    await appendJsonl(auditFile(this.repo, yearMonth()), full);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/service.test.ts`
Expected: PASS — 5 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/memory/service.ts tests/memory/service.test.ts
git commit -m "feat: add MemoryService over storage layer"
```

---

## Task 7: MCP-Tool-Definitionen (Handler)

**Files:**
- Create: `src/mcp/tools.ts`
- Test: `tests/mcp/tools.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/mcp/tools.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeTools } from "../../src/mcp/tools";
import { MemoryService } from "../../src/memory/service";
import { writeEntry } from "../../src/storage/markdownStore";
import { kbDir } from "../../src/storage/paths";

describe("makeTools", () => {
  let repo: string;
  let tools: ReturnType<typeof makeTools>;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "tools-"));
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

  it("exposes the expected tool names", () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      "memory_audit", "memory_bootstrap", "memory_daily_append",
      "memory_get", "memory_search", "memory_session_update",
    ]);
  });

  it("memory_search returns text content with hits", async () => {
    await writeEntry(path.join(kbDir(repo), "k.md"), {
      frontmatter: { id: "k1", title: "Caching" }, body: "prompt caching tips",
    });
    const res = await tool("memory_search").handler({ query: "caching" });
    expect(res.content[0].type).toBe("text");
    expect(res.content[0].text).toMatch(/k1/);
  });

  it("memory_bootstrap returns the directive", async () => {
    const res = await tool("memory_bootstrap").handler({});
    expect(res.content[0].text).toMatch(/MANDATORY/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/mcp/tools.test.ts`
Expected: FAIL — Cannot find module `../../src/mcp/tools`.

- [ ] **Step 3: Write the implementation**

`src/mcp/tools.ts`:
```ts
import { z } from "zod";
import type { MemoryService } from "../memory/service";

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  handler: (args: any) => Promise<ToolResult>;
}

function text(value: unknown): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

export function makeTools(service: MemoryService): ToolDef[] {
  return [
    {
      name: "memory_bootstrap",
      description: "Return the mandatory memory directive, hard rules, and the latest handoff. Call at task start.",
      inputSchema: {},
      handler: async () => text(await service.bootstrap()),
    },
    {
      name: "memory_search",
      description: "Granular keyword search over knowledge base, agent and session memory. Returns ranked snippets.",
      inputSchema: {
        query: z.string(),
        layers: z.array(z.enum(["knowledge", "agent", "session"])).optional(),
        limit: z.number().int().positive().optional(),
      },
      handler: async (args) => text(await service.search(args.query, { layers: args.layers, limit: args.limit })),
    },
    {
      name: "memory_get",
      description: "Fetch the full memory entry for a given id.",
      inputSchema: { id: z.string() },
      handler: async (args) => text(await service.get(args.id)),
    },
    {
      name: "memory_session_update",
      description: "Update the current session memory (focus, tasks, open questions).",
      inputSchema: {
        sessionId: z.string(),
        focus: z.string(),
        tasks: z.array(z.string()),
        openQuestions: z.array(z.string()),
      },
      handler: async (args) => {
        await service.sessionUpdate(args.sessionId, {
          focus: args.focus, tasks: args.tasks, openQuestions: args.openQuestions,
        });
        return text("ok");
      },
    },
    {
      name: "memory_daily_append",
      description: "Append a daily note / handoff entry.",
      inputSchema: { kind: z.enum(["log", "handoff"]), text: z.string(), session: z.string().optional() },
      handler: async (args) => {
        await service.dailyAppend({ kind: args.kind, text: args.text, session: args.session });
        return text("ok");
      },
    },
    {
      name: "memory_audit",
      description: "Append an audit record (verdict, failure, incident).",
      inputSchema: { kind: z.string(), data: z.record(z.unknown()) },
      handler: async (args) => {
        await service.audit({ kind: args.kind, data: args.data });
        return text("ok");
      },
    },
  ];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/mcp/tools.test.ts`
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/mcp/tools.ts tests/mcp/tools.test.ts
git commit -m "feat: add MCP tool definitions and handlers"
```

---

## Task 8: MCP-Server zusammenbauen + Entry-Point

**Files:**
- Create: `src/mcp/server.ts`
- Create: `src/mcp/main.ts`
- Modify: `package.json` (bin)
- Test: `tests/mcp/server.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/mcp/server.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildServer } from "../../src/mcp/server";
import { MemoryService } from "../../src/memory/service";

describe("buildServer", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "srv-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("builds an McpServer with the memory instructions and tools without throwing", () => {
    const { server, instructions } = buildServer(new MemoryService(repo));
    expect(instructions).toMatch(/MANDATORY/);
    expect(server).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/mcp/server.test.ts`
Expected: FAIL — Cannot find module `../../src/mcp/server`.

- [ ] **Step 3: Write the implementations**

`src/mcp/server.ts`:
```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MemoryService } from "../memory/service";
import { makeTools } from "./tools";
import { MEMORY_DIRECTIVE } from "../memory/directive";

export function buildServer(service: MemoryService): { server: McpServer; instructions: string } {
  const instructions = MEMORY_DIRECTIVE;
  const server = new McpServer(
    { name: "claude-memory", version: "0.0.1" },
    { instructions },
  );

  for (const tool of makeTools(service)) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema as z.ZodRawShape },
      tool.handler,
    );
  }

  return { server, instructions };
}
```

`src/mcp/main.ts`:
```ts
#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server";
import { MemoryService } from "../memory/service";
import { resolveRepoRoot } from "../repo";

async function main(): Promise<void> {
  const repo = await resolveRepoRoot();
  const { server } = buildServer(new MemoryService(repo));
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Add to `package.json` a `"bin"` block (next to `"scripts"`) and a build script:
```json
  "bin": {
    "claude-memory-mcp": "dist/mcp/main.js"
  },
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "build": "tsc -p tsconfig.json"
  },
```

> Note: `tsconfig.json` already emits to `dist/` (Plan 1). The packaged binary path is `dist/mcp/main.js`. During development the server is run via `tsx src/mcp/main.ts`; the installer (Plan 3) wires the built `dist` path.

- [ ] **Step 4: Run test + typecheck to verify they pass**

Run: `npx vitest run tests/mcp/server.test.ts && npm run typecheck`
Expected: PASS — 1 test passed; typecheck exits 0.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — all Plan 1 + Plan 2 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/mcp/server.ts src/mcp/main.ts package.json tests/mcp/server.test.ts
git commit -m "feat: assemble MCP server with stdio entry point"
```

---

## Self-Review-Ergebnis (Plan 2)

- **Spec-Abdeckung:** MCP als zentrale Drehscheibe (Abschnitt 3) ✓; Tools `memory_bootstrap/search/get/session_update/daily_append/audit` (Abschnitt 6) ✓; Pflicht-Direktive als Server-Instructions (Abschnitt 10) ✓; steckbare `SearchProvider` für Tier 1/2 + Tier-0-Default (Abschnitt 11) ✓. `memory_check` und Lern-Tools sind bewusst Plan 4/5.
- **Platzhalter:** keine — vollständiger Code je Schritt.
- **Typ-Konsistenz:** `MemoryService`-Methoden (`bootstrap/search/get/sessionUpdate/dailyAppend/audit`) stimmen zwischen `service.ts`, `tools.ts` und Tests überein. `SearchHit`/`SearchDoc`/`SearchProvider` einheitlich. Storage-Funktionen aus Plan 1 (`writeEntry/readEntry/listEntries/appendJsonl/readJsonl` + Pfad-Helfer) unverändert genutzt.
