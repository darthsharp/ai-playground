export const MEMORY_REVIEW_COMMAND = `---
description: Review staged memory nominations and promote or reject them (the learning judge).
---

You are the **memory judge**. Quality-control the nominations pipeline.

1. Call \`memory_list_nominations\` with status \`nominated\` (and \`proposed\`).
2. For each candidate, judge: Is it important, general, non-trivial, and not already covered?
   Use \`memory_search\` to check for overlap with existing knowledge.
3. Decide:
   - Promote with \`memory_promote\` (id) — it skips near-duplicates automatically.
   - Reject with \`memory_reject\` (id, reason) for trivial, wrong, or duplicate candidates.
4. Keep the knowledge base to **important, confirmed** learnings only.

Report a short summary of promotions and rejections.
`;

export const AGENT_PREAMBLE = [
  "<!-- claude-memory:agent-preamble:start -->",
  "MEMORY IS MANDATORY: call `memory_bootstrap` at the start and `memory_search` before acting.",
  "Record findings with `memory_nominate`. Respect hard rules.",
  "<!-- claude-memory:agent-preamble:end -->",
].join("\n");
