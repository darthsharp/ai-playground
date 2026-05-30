import { z } from "zod";
import type { MemoryService } from "../memory/service";

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  handler: (args: any) => Promise<ToolResult>;
}

function text(value: unknown): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

export function makeTools(service: MemoryService): ToolDef[] {
  return [
    {
      name: "memory_bootstrap",
      description: "Return the mandatory memory directive, hard rules, and the latest handoff. Call at task start.",
      inputSchema: {},
      handler: async () => text(await service.bootstrap()),
    },
    {
      name: "memory_search",
      description: "Granular keyword search over knowledge base, agent and session memory. Returns ranked snippets.",
      inputSchema: {
        query: z.string(),
        layers: z.array(z.enum(["knowledge", "agent", "session"])).optional(),
        limit: z.number().int().positive().optional(),
      },
      handler: async (args) => text(await service.search(args.query, { layers: args.layers, limit: args.limit })),
    },
    {
      name: "memory_get",
      description: "Fetch the full memory entry for a given id.",
      inputSchema: { id: z.string() },
      handler: async (args) => text(await service.get(args.id)),
    },
    {
      name: "memory_session_update",
      description: "Update the current session memory (focus, tasks, open questions).",
      inputSchema: {
        sessionId: z.string(),
        focus: z.string(),
        tasks: z.array(z.string()),
        openQuestions: z.array(z.string()),
      },
      handler: async (args) => {
        await service.sessionUpdate(args.sessionId, {
          focus: args.focus, tasks: args.tasks, openQuestions: args.openQuestions,
        });
        return text("ok");
      },
    },
    {
      name: "memory_daily_append",
      description: "Append a daily note / handoff entry.",
      inputSchema: { kind: z.enum(["log", "handoff"]), text: z.string(), session: z.string().optional() },
      handler: async (args) => {
        await service.dailyAppend({ kind: args.kind, text: args.text, session: args.session });
        return text("ok");
      },
    },
    {
      name: "memory_audit",
      description: "Append an audit record (verdict, failure, incident).",
      inputSchema: { kind: z.string(), data: z.record(z.unknown()) },
      handler: async (args) => {
        await service.audit({ kind: args.kind, data: args.data });
        return text("ok");
      },
    },
    {
      name: "memory_nominate",
      description: "Stage a candidate learning in the nominations queue.",
      inputSchema: { type: z.string(), content: z.string(), evidence: z.string().optional() },
      handler: async (args) => {
        const id = await service.nominate({ type: args.type, content: args.content, evidence: args.evidence });
        return text({ id });
      },
    },
    {
      name: "memory_list_nominations",
      description: "List nominations, optionally filtered by status (nominated|proposed|promoted|rejected).",
      inputSchema: { status: z.enum(["nominated", "proposed", "promoted", "rejected"]).optional() },
      handler: async (args) => text(await service.listNominations(args.status)),
    },
    {
      name: "memory_promote",
      description: "Promote a nomination into the knowledge base (skips near-duplicates).",
      inputSchema: { id: z.string() },
      handler: async (args) => text(await service.promote(args.id)),
    },
    {
      name: "memory_reject",
      description: "Reject a nomination with an optional reason.",
      inputSchema: { id: z.string(), reason: z.string().optional() },
      handler: async (args) => {
        await service.reject(args.id, args.reason);
        return text("ok");
      },
    },
  ];
}
