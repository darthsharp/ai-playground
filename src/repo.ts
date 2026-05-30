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
