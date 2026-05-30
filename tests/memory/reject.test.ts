import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryService } from "../../src/memory/service";

describe("MemoryService setStatus/reject", () => {
  let repo: string;
  let svc: MemoryService;

  beforeEach(async () => {
    repo = await fs.mkdtemp(path.join(os.tmpdir(), "rej-"));
    svc = new MemoryService(repo);
  });
  afterEach(async () => {
    await fs.rm(repo, { recursive: true, force: true });
  });

  it("setStatus updates the latest status for an id", async () => {
    const id = await svc.nominate({ type: "pattern", content: "X" });
    await svc.setStatus(id, "proposed");
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("proposed");
  });

  it("reject marks the nomination rejected", async () => {
    const id = await svc.nominate({ type: "pattern", content: "X" });
    await svc.reject(id, "too trivial");
    const latest = (await svc.listNominations()).find((n) => n.id === id);
    expect(latest?.status).toBe("rejected");
  });

  it("setStatus throws on unknown id", async () => {
    await expect(svc.setStatus("nope", "proposed")).rejects.toThrow(/unknown nomination/);
  });
});
