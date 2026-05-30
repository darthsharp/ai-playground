import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendJsonl, readJsonl } from "../../src/storage/jsonlStore";

describe("jsonlStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "jsonl-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("appends records and reads them back in order", async () => {
    const file = path.join(dir, "logs", "audit.jsonl");
    await appendJsonl(file, { id: "a1", kind: "verdict" });
    await appendJsonl(file, { id: "a2", kind: "failure" });
    const records = await readJsonl<{ id: string; kind: string }>(file);
    expect(records).toEqual([
      { id: "a1", kind: "verdict" },
      { id: "a2", kind: "failure" },
    ]);
  });

  it("returns [] for a missing file", async () => {
    const records = await readJsonl(path.join(dir, "missing.jsonl"));
    expect(records).toEqual([]);
  });

  it("ignores blank lines", async () => {
    const file = path.join(dir, "a.jsonl");
    await appendJsonl(file, { v: 1 });
    await fs.appendFile(file, "\n   \n", "utf8");
    const records = await readJsonl<{ v: number }>(file);
    expect(records).toEqual([{ v: 1 }]);
  });
});
