---
name: local-slm-worker
description: Use the local Sharp-MiniCPM5-2B SLM worker via the harness-local-slm MCP server for grounded search, chunked extraction, and test log digestion.
---

# Local SLM Worker Workflow

Use the `harness-local-slm` MCP server to offload heavy read/filter/extract work to the local `Sharp-MiniCPM5-2B-Q6_K_XL.gguf` model running on `http://127.0.0.1:8081/v1`.

## 1. Ensure the Local Server Is Running

If `local_*` MCP calls fail with a connection error on `127.0.0.1:8081`, start `llama serve` in the background:

```bash
/Users/trminhchu/.local/bin/llama serve \
  -m /Users/trminhchu/Documents/research/harness_engineer/Sharp-MiniCPM5-2B-Q6_K_XL.gguf \
  --port 8081 -c 8192 --host 127.0.0.1
```

## 2. Typed MCP Tools

- `local_search_and_cite(workspace_dir, query, glob?, max_hits?)`
  - Chunks matching files, runs the local SLM, verifies every `verbatim_quote` exists on disk, and unions hits with deterministic `grep` to prevent silent omissions.
- `local_chunk_extract(workspace_dir, path, instruction)`
  - Chunks a large file or log and extracts structured items with verbatim `span_quote` verification.
- `local_run_and_digest(workspace_dir, cmd, focus?)`
  - Runs allowlisted commands (`python3 -m unittest`, `pytest`, `python3 -m py_compile`, `git status`, `git diff`), parses exit codes/counts deterministically, and clusters failure logs with the local SLM.
- `expand_artifact(workspace_dir, handle_id, start_line?, end_line?)`
  - Retrieves raw lines from `.harness_artifacts/` when a digest is not detailed enough.
