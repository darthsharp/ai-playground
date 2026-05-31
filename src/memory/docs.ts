import path from "node:path";
import { listEntries, readEntry } from "../storage/markdownStore";
import { memoryRoot } from "../storage/paths";

export type DocLayer = "knowledge" | "agent" | "session";

export interface SearchDoc {
  id: string;
  layer: DocLayer;
  title: string;
  text: string;
  path: string;
}

interface LayerSpec {
  layer: DocLayer;
  dir: string;
}

async function docsForLayer(spec: LayerSpec): Promise<SearchDoc[]> {
  const files = await listEntries(spec.dir);
  const docs: SearchDoc[] = [];
  for (const file of files) {
    let entry;
    try {
      entry = await readEntry(file);
    } catch {
      continue; // skip a corrupt entry, consistent with readHardRules
    }
    const fm = entry.frontmatter as { id?: string; title?: string };
    const base = path.basename(file, ".md");
    docs.push({
      id: fm.id ?? base,
      layer: spec.layer,
      title: fm.title ?? base,
      text: entry.body,
      path: file,
    });
  }
  return docs;
}

export async function collectDocs(repo: string): Promise<SearchDoc[]> {
  const root = memoryRoot(repo);
  const specs: LayerSpec[] = [
    { layer: "knowledge", dir: path.join(root, "knowledge-base") },
    { layer: "agent", dir: path.join(root, "agents") },
    { layer: "session", dir: path.join(root, "sessions") },
  ];
  const all = await Promise.all(specs.map(docsForLayer));
  return all.flat();
}
