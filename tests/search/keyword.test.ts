import { describe, it, expect } from "vitest";
import { KeywordProvider } from "../../src/search/keyword";
import type { SearchDoc } from "../../src/memory/docs";

const docs: SearchDoc[] = [
  { id: "1", layer: "knowledge", title: "Database migrations", text: "run migrations carefully", path: "/1.md" },
  { id: "2", layer: "agent", title: "Logging", text: "use structured logging everywhere", path: "/2.md" },
  { id: "3", layer: "session", title: "Misc", text: "nothing relevant here", path: "/3.md" },
];

describe("KeywordProvider", () => {
  const provider = new KeywordProvider();

  it("ranks title matches above body matches and excludes zero-score docs", async () => {
    const hits = await provider.search("logging", docs, 10);
    expect(hits.map((h) => h.id)).toEqual(["2"]);
    expect(hits[0].title).toBe("Logging");
    expect(hits[0].snippet.length).toBeGreaterThan(0);
  });

  it("respects the limit", async () => {
    const hits = await provider.search("migrations logging", docs, 1);
    expect(hits).toHaveLength(1);
  });

  it("returns [] when nothing matches", async () => {
    expect(await provider.search("zzz", docs, 10)).toEqual([]);
  });
});
