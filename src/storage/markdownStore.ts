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
