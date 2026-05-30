import matter from "gray-matter";
import type { MarkdownEntry } from "../types";

export function parseMarkdown<F = Record<string, unknown>>(raw: string): MarkdownEntry<F> {
  const parsed = matter(raw);
  return { frontmatter: parsed.data as F, body: parsed.content.trim() };
}

export function serializeMarkdown<F extends object>(entry: MarkdownEntry<F>): string {
  return matter.stringify(entry.body, entry.frontmatter as Record<string, unknown>);
}
