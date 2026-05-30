import { promises as fs } from "node:fs";
import path from "node:path";
import { memoryRoot, configFile } from "../storage/paths";
import { DEFAULT_CONFIG } from "../storage/config";

const LAYER_DIRS = ["knowledge-base", "agents", "sessions", "daily", "nominations", "audit"];
const GITATTRIBUTES = "*.jsonl merge=union\n";
const GITIGNORE = "index/\n";

async function writeIfAbsent(file: string, content: string): Promise<void> {
  try {
    await fs.stat(file);
  } catch {
    await fs.writeFile(file, content, "utf8");
  }
}

export async function scaffold(repo: string): Promise<void> {
  const root = memoryRoot(repo);
  for (const dir of LAYER_DIRS) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
  }
  await writeIfAbsent(configFile(repo), JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n");
  await fs.writeFile(path.join(root, ".gitattributes"), GITATTRIBUTES, "utf8");
  await fs.writeFile(path.join(root, ".gitignore"), GITIGNORE, "utf8");
}
