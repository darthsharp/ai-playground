import type { NominationRecord } from "../types";

export function reduceNominations(records: NominationRecord[]): NominationRecord[] {
  const latest = new Map<string, NominationRecord>();
  for (const r of records) latest.set(r.id, r);
  return [...latest.values()];
}
