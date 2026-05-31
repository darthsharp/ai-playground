import { promises as fs } from "node:fs";
import path from "node:path";
import { scaffold } from "./scaffold";
import { patchClaudeMd } from "./claudemd";
import { patchSettings } from "./settings";
import { copyReviewCommand, patchAgentPreamble } from "./install-extras";
import { memoryRoot, configFile, nominationsFile } from "../storage/paths";
import { readJsonl } from "../storage/jsonlStore";
import type { NominationRecord } from "../types";

export async function init(repo: string): Promise<void> {
  await scaffold(repo);
  await patchClaudeMd(repo);
  await patchSettings(repo);
  await copyReviewCommand(repo);
  await patchAgentPreamble(repo);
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
