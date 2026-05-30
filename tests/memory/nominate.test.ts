import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";

describe("MemoryService nominate/list", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "nom-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("nominate stores a record retrievable via listNominations", async () => {
    const id = await svc.nominate({ type: "pattern", content: "Always pin versions" });
    const all = await svc.listNominations();
    expect(all.map((n) => n.id)).toContain(id);
    expect(all[0].status).toBe("nominated");
  });

  it("listNominations filters by status", async () => {
    await svc.nominate({ type: "pattern", content: "X" });
    expect(await svc.listNominations("promoted")).toEqual([]);
    expect((await svc.listNominations("nominated")).length).toBe(1);
  });
});
