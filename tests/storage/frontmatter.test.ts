import { describe, it, expect } from "vitest";
import { parseMarkdown, serializeMarkdown } from "../../src/storage/frontmatter";
import type { KnowledgeFrontmatter } from "../../src/types";

describe("frontmatter", () => {
  it("parses frontmatter and trims the body", () => {
    const raw = "---\ntitle: Hello\ntags:\n  - a\n---\n\nBody text\n";
    const entry = parseMarkdown<{ title: string; tags: string[] }>(raw);
    expect(entry.frontmatter.title).toBe("Hello");
    expect(entry.frontmatter.tags).toEqual(["a"]);
    expect(entry.body).toBe("Body text");
  });

  it("round-trips an entry without data loss", () => {
    const fm: KnowledgeFrontmatter = {
      id: "k1", title: "Rule", tags: ["x"], enforcement: "hard", created: "2026-05-30",
    };
    const serialized = serializeMarkdown({ frontmatter: fm, body: "Do the thing." });
    const reparsed = parseMarkdown<KnowledgeFrontmatter>(serialized);
    expect(reparsed.frontmatter).toEqual(fm);
    expect(reparsed.body).toBe("Do the thing.");
  });

  it("is deterministic for identical input", () => {
    const entry = { frontmatter: { id: "k1", title: "Rule" }, body: "b" };
    expect(serializeMarkdown(entry)).toBe(serializeMarkdown(entry));
  });
});
