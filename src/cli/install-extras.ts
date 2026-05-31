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
