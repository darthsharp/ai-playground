#!/usr/bin/env node
import { parseArgs } from "node:util";
import { init, update, doctor, review } from "./commands";
import { resolveRepoRoot } from "../repo";

export async function run(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { repo: { type: "string" } },
  });
  const command = positionals[0];
  const repo = values.repo ? await resolveRepoRoot(values.repo) : await resolveRepoRoot();

  switch (command) {
    case "init":
      await init(repo);
      console.log(`claude-memory initialised in ${repo}`);
      return 0;
    case "update":
      await update(repo);
      console.log(`claude-memory updated in ${repo}`);
      return 0;
    case "doctor": {
      const report = await doctor(repo);
      for (const c of report.checks) {
        console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
      }
      return report.ok ? 0 : 1;
    }
    case "review": {
      const proposed = await review(repo);
      if (proposed.length === 0) console.log("No proposed nominations.");
      for (const n of proposed) console.log(`- [${n.id}] ${n.content}`);
      return 0;
    }
    default:
      console.log("Usage: claude-memory <init|update|doctor|review> [--repo <path>]");
      return 1;
  }
}

// Entry-Point: only run when executed directly.
if (import.meta.url === `file://${process.argv[1]}`) {
  run(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
