import type { SearchDoc } from "../memory/docs";
import type { SearchHit, SearchProvider } from "./types";

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function count(terms: string[], term: string): number {
  let n = 0;
  for (const t of terms) if (t === term) n += 1;
  return n;
}

export function scoreDoc(queryTerms: string[], doc: SearchDoc): number {
  const titleTerms = tokenize(doc.title);
  const bodyTerms = tokenize(doc.text);
  let score = 0;
  for (const q of queryTerms) {
    score += count(titleTerms, q) * 3;
    score += count(bodyTerms, q);
  }
  return score;
}

function snippet(doc: SearchDoc): string {
  const trimmed = doc.text.replace(/\s+/g, " ").trim();
  return trimmed.length > 200 ? trimmed.slice(0, 197) + "..." : trimmed;
}

export class KeywordProvider implements SearchProvider {
  async search(query: string, docs: SearchDoc[], limit: number): Promise<SearchHit[]> {
    const queryTerms = tokenize(query);
    return docs
      .map((doc) => ({ doc, score: scoreDoc(queryTerms, doc) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ doc, score }) => ({
        id: doc.id,
        layer: doc.layer,
        title: doc.title,
        snippet: snippet(doc),
        score,
        path: doc.path,
      }));
  }
}
