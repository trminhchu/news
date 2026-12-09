---
trigger: always_on
description: Guidelines for delegating bounded search, extraction, and test log digestion to the local SLM MCP server.
---

# Local SLM Delegation Rules

When working in this repository with the `harness-local-slm` MCP server enabled:

1. **Delegate large, bounded, checkable inputs:**
   - Broad repo/document search → `local_search_and_cite` (automatically grounded with verbatim quotes and unioned with deterministic `grep`).
   - Structured extraction from large files or logs (>12 KB) → `local_chunk_extract`.
   - Test/build execution with noisy failure logs → `local_run_and_digest`.
2. **Do NOT over-delegate:**
   - Read small, decisive files (<12 KB / ~3k tokens) directly.
   - Never delegate global planning, final synthesis, cross-file design judgment, or absence claims ("nothing else uses X").
3. **Inspect full outputs losslessly:**
   - When a `local_*` tool returns a `handle_id`, call `expand_artifact` for specific line ranges if you need more detail.
