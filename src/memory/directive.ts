export const MEMORY_DIRECTIVE = [
  "MEMORY IS MANDATORY. This repository has a multi-layer memory.",
  "At the start of every task you MUST call `memory_bootstrap` for hard rules and the latest handoff.",
  "Before acting on a topic you MUST call `memory_search` to retrieve relevant knowledge granularly —",
  "never assume the knowledge base is empty.",
  "Record progress with `memory_session_update` and `memory_daily_append`.",
  "Hard rules are enforced; soft rules are advisory. Do not bypass the memory.",
].join(" ");
