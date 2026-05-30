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
