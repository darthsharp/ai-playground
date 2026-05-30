import { promises as fs } from "node:fs";
import { configFile } from "./paths";

export interface MemoryConfig {
  /** When true, high-confidence proposals auto-promote without human confirmation. */
  autoPromote: boolean;
  judge: {
    trigger: "command" | "session-end" | "both";
  };
  search: {
    vectorBackend: "none" | "embedded" | "external" | "memory";
    embeddingProvider: "none" | "local" | "voyage";
  };
}

export const DEFAULT_CONFIG: MemoryConfig = {
  autoPromote: false,
  judge: { trigger: "both" },
  search: { vectorBackend: "none", embeddingProvider: "none" },
};

export async function loadConfig(repoRoot: string): Promise<MemoryConfig> {
  let raw: string;
  try {
    raw = await fs.readFile(configFile(repoRoot), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return DEFAULT_CONFIG;
    throw err;
  }
  return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<MemoryConfig>) };
}
