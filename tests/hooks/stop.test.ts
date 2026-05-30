import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runStop } from "../../src/hooks/stop";
import { MemoryService } from "../../src/memory/service";
import { readJsonl } from "../../src/storage/jsonlStore";
import { dailyFile } from "../../src/storage/paths";

describe("runStop", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "stop-"));
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("appends a handoff daily record", async () => {
    await runStop(new MemoryService(repo), "session-ended");
    const today = new Date().toISOString().slice(0, 10);
    const records = await readJsonl<{ kind: string; text: string }>(dailyFile(repo, today));
    expect(records.some((r) => r.kind === "handoff" && r.text === "session-ended")).toBe(true);
  });
});
