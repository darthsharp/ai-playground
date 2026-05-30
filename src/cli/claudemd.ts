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
