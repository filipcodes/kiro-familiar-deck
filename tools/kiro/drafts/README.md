# Drafts

Kiro cannot write `.kiro/settings/` or `.kiroignore`, so paste these by hand.

- `mcp.json` → merge its `mcpServers` into `.kiro/settings/mcp.json` (keep any servers already there). Servers: `chrome-devtools` (used by the `web-perf` agent), `context7` (library docs), `aws-docs` (AWS docs for website hosting), `github` (GitHub remote MCP).
- `kiroignore` → copy to `.kiroignore` at the repo root.
- Env vars: set `GITHUB_PAT` (fine-grained token, read-only repo scopes unless you need writes) before starting Kiro, then add `GITHUB_PAT` under the Kiro setting "Mcp Approved Env Vars"; Kiro expands only approved variables.
- Optional: Context7 works without a key at lower rate limits. For higher limits add `"headers": { "Authorization": "Bearer ${CONTEXT7_API_KEY}" }` and approve `CONTEXT7_API_KEY` the same way.
- Requires `npx` (Node) for chrome-devtools and `uvx` (uv) for aws-docs.
- `autoApprove`: context7 `resolve-library-id` and `query-docs`, aws-docs `search_documentation` and `read_documentation` (read-only lookups). chrome-devtools and github stay on prompts; `web-perf` restricts chrome-devtools tools itself.
- Caveats: aws-docs `read_documentation` and the GitHub server's tool set were not checked against current docs; remove an `autoApprove` entry if Kiro reports an unknown tool.
