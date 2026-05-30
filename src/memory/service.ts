import path from "node:path";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { collectDocs } from "./docs";
import { MEMORY_DIRECTIVE } from "./directive";
import { KeywordProvider } from "../search/keyword";
import type { SearchProvider, SearchHit } from "../search/types";
import { readEntry, writeEntry, listEntries } from "../storage/markdownStore";
import { appendJsonl, readJsonl } from "../storage/jsonlStore";
import {
  kbDir, sessionFile, dailyFile, auditFile, dailyDir, nominationsFile,
} from "../storage/paths";
import type { MarkdownEntry, KnowledgeFrontmatter, DailyRecord, AuditRecord, MatchCondition, NominationRecord, NominationStatus } from "../types";
import { reduceNominations } from "./nominations";
import { evaluateMatch } from "../enforce/match";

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

const DEDUP_SCORE_THRESHOLD = 3;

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

  // Resilient KB scan: a single corrupt/unparseable entry is skipped rather than
  // aborting the whole scan (so SessionStart bootstrap and enforcement stay alive).
  private async readHardRules(): Promise<HardRule[]> {
    const files = await listEntries(kbDir(this.repo));
    const rules: HardRule[] = [];
    for (const file of files) {
      let entry;
      try {
        entry = await readEntry<KnowledgeFrontmatter>(file);
      } catch {
        continue; // skip corrupt entry
      }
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

  async bootstrap(): Promise<BootstrapResult> {
    const hardRules = (await this.readHardRules()).map(({ id, title, body }) => ({ id, title, body }));
    return { directive: MEMORY_DIRECTIVE, hardRules, lastHandoff: await this.lastHandoff() };
  }

  async listHardRules(): Promise<HardRule[]> {
    return this.readHardRules();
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

  async promote(id: string): Promise<{ promoted: boolean; path?: string; duplicateOf?: string }> {
    const cur = await this.latestNomination(id);
    if (!cur) throw new Error(`unknown nomination ${id}`);

    if (cur.status === "promoted") {
      return { promoted: true, path: path.join(kbDir(this.repo), `${id}.md`) };
    }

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

  private async lastHandoff(): Promise<string | undefined> {
    const dir = dailyDir(this.repo);
    let names: string[];
    try {
      names = (await fs.readdir(dir)).filter((n) => n.endsWith(".jsonl")).sort();
    } catch {
      return undefined;
    }
    for (const name of names.reverse()) {
      const records = await readJsonl<DailyRecord>(path.join(dir, name));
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
