import type { SearchDoc, DocLayer } from "../memory/docs";

export interface SearchHit {
  id: string;
  layer: DocLayer;
  title: string;
  snippet: string;
  score: number;
  path: string;
}

export interface SearchProvider {
  search(query: string, docs: SearchDoc[], limit: number): Promise<SearchHit[]>;
}
