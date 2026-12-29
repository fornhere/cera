# cera

**Warm memory tablets for all your AI agents.**

*cera* (Latin for the ancient Roman wax writing tablet — warm to inscribe, cool to seal, reusable without bloat) is an ultra-lightweight, local-first shared memory layer for **Claude Code, Claude Desktop, Codex, Cursor, Antigravity, Gemini CLI, Windsurf**, and any MCP-compatible agent.

Each project has a **wax tablet** (`~/.cera/tablets/*.md`) with a short active section and a searchable archive.

![Cera Console — Memory workspace](docs/console-memory.png)

![Cera Console — 7-agent orbit](docs/console-agents.png)

---

## What does it cost?

Cera uses four MCP tools and local Markdown and JSONL files. Keyword search needs no model or API key. The first read returns a short index. Ask for another page or search for a source when you need it.

For a known project, one `cera_map` call with `tablet` and `agent` returns a brief. In a Turkish sandbox with 30 projects and 12 tasks, a lite brief including tool definition, name, arguments and reply took 251 tokens. Ten checks with two updates took 548 tokens total. The [sandbox report](CERA-SANDBOX.md) (Turkish) lists workloads and comparison costs. Small projects can cost less to read directly.

The console and `cera doctor` count JSON arguments and text replies of completed MCP calls locally with `o200k_base`. These totals exclude schemas, protocol envelopes and failed calls. The percentage in Usage still models a full-memory alternative with assumed costs. Client caching, provider billing and rate limits can differ.

---

## Batches, change checks and optional semantic search

- Pass an array of 1–128 strings as `text` to `cera_save` for one tablet. The whole batch commits under one lock. Each string gets a revision and an ID in input order. A repeated batch appends again. Single-note retry handling is unchanged.
- Use `cera_map({tablet, agent, q: [id1, id2]})` to fetch full notes by bare ID, including archived notes. The reply contains `rev`, ordered `items` (null for missing IDs) and a `watch` handle for named agents. Keep the IDs and original items.
- Poll `cera_map({agent, q: watch, since: rev})` only while the prior data is available. `=` means unchanged. Otherwise update the revision and apply `delta` by zero-based index or replace the list with `items`. This checks only those IDs. Use the tablet brief for new notes. Omit `since` to reload the full list. After a restart or eviction from the 64-entry server cache, resend the original tablet and IDs.
- Normal searches give previews and references. An exact match past the preview returns the source. For a complete note use `q: "tablet#id"`. Active note text and IDs have a SHA-256 checksum on rewrite. New archive rows carry individual checksums. Changing protected text by hand can prevent reads. Legacy rows without checksums remain readable. Checksums detect changes and do not repair missing data.
- Optional CPU search uses [multilingual MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2). Run `python3 scripts/install-embeddings.py` (or `py -3.14 scripts/install-embeddings.py` on Windows) once. The installer downloads and verifies the model and creates an isolated Python environment in `~/.cache/cera/minilm`. Set `CERA_MODEL_DIR` for a different trusted installation directory. Use `q: "~how do I reset my password?"` to rank by meaning plus keyword relevance. The model encodes the first 128 model tokens of each note. Plain search and ID reads still cover the full text. The local `minilm-v1.sqlite` cache in the Cera home contains content hashes and vectors shared by processes, including older versions until the cache is cleared. Treat it as private. Model errors and timeouts return labeled keyword results. Inference uses no network.

See [comparison and scale results](CERA-COMPARISON.md) (Turkish). Run `node scripts/scale-memory.mjs` after building for the seven-client check.

## Quick Start (1-time setup)

```bash
# Download the prebuilt v0.1.0 release tarball and install globally
# (On Windows PowerShell 5.1, use `curl.exe -fLO ...`)
curl -fLO https://github.com/lingobuilds/cera/releases/download/v0.1.0/cera-memory-0.1.0.tgz
npm install -g ./cera-memory-0.1.0.tgz

# 1. Auto-detect and link all installed AI agents (offers to open the console)
cera init

# 2. Open the visual Cera Console anytime in your browser
cera ui

# 3. Check linked agents & token savings in the terminal
cera doctor
```

*(From source: `git clone https://github.com/lingobuilds/cera.git && cd cera && npm install && npm run build && npm link`, then run `cera init` / `cera ui`.)*

Linked clients launch `cera mcp` over stdio. A separate background service is optional. Run `cera ui` to inspect memory, test configurations or view estimates. Restart an existing MCP session or console after updating its code to load the new version.

---

## How It Works

### 1. Choose how much to read
- **Brief** · For a known project use `cera_map(agent,tablet)` or `cera map --tablet checkout --agent codex`. The brief shows recent preferences, status, selected notes and one addressed task. Sealed tablets stay sealed.
- **Changes** · In the same MCP session pass the last brief revision as `since` only when the previous context is still available. Cera compares current state to its last read for that agent and tablet. After a restart, a missed revision or eviction from the 32-entry cache, expect a new brief marked `RESET`. Large changes also return a brief. Use a full read for detail.
- **Search** · Global search combines keywords with a limited local Turkish/English synonym list. Synonyms match whole words. Add `q` to a tablet request or use `cera map --tablet checkout --q payment` for broader developer concepts and two results per page. Record IDs and explicit links stay exact.
- **Lite** · `cera mcp --lite` or `cera init --agents cursor --lite --no-open` starts with just `cera_map`. Call it with `full: true` and refresh the tool list for the other three tools. Use the default four-tool mode for clients with static lists or frequent writes. Re-linking updates configuration and managed instructions. Existing installations keep their settings until explicitly changed.
- **Warm map** · `cera_map` returns up to 960 characters per index page, prioritizing recent profile preferences and alternating addressed tasks with project summaries. Cold projects and sealed tablets stay off the default index. Repeat the same call with `page: 2` when it says `MORE: page=2`. CLI users can pass `--page 2`. Pages reflect current data and may shift after writes.
- **One tablet** · `cera_open` budgets 1,600 characters for the summary and active note previews. Notes retain the full trimmed text. Previews show up to 220 characters per note. Use `cera_map(q="tablet#id")` for the complete record. Headers, a task preview and the optional 15 archived notes add to the response. To see all open tasks for a tablet, pass just its ID to `cera_handoff` or run `cera handoff <tablet>`.
- **Overflow** · Older facts move to `~/.cera/archive/<tablet>.jsonl` first. Next steps take priority over older decisions, but even next steps can overflow. Use a handoff for work that must stay in the recipient's queue.
- **Source lookup** · Save a note mentioning `[[checkout]]` and search for `[[checkout]]` to find explicit references across projects. A save returns a reference such as `api#0123456789ab`. Use that exact string in the console search, `cera map --q` or `cera_map(q)` to retrieve the stored record even after archival. Search results also support paging.

### 2. Thermal Memory
- Unsealed tablets with slots, pins or open handoffs stay **hot (65–100°)**.
- Untouched tablets cool exponentially (7-day half-life) and drop off the map below `15°`.
- Explicit `cera_open()` or **Reheat** warms any cold tablet back up instantly.

### 3. Safe Cross-Agent Collaboration
- Saves append notes. A new summary can replace a previous summary. Resolving a note moves it to the archive.
- The console note editor, CLI and named MCP writers reuse the last note ID for an identical consecutive retry within 60 seconds. Changes to kind, author or summary, explicit resolutions and intervening writes remain separate.
- **Ownership** · Pass `tablet`, `id`, `from` and `stage` to `cera_handoff`. Use `received` or `working` to claim an open task, `release` to return it, and `doneId` with `from` to finish. Claims coordinate cooperative clients. Names are self-reported and the console can finish a task. Restart older writers before relying on ownership metadata.
- Per-tablet file locks serialize concurrent writes. The sandbox test exercises seven separate MCP processes.
- **Optimistic revision diffs (`rev`)** return other agents’ newer active entries when the caller supplies its last seen revision to `cera_save`.
- **Handoffs** · Tasks appear on the recipient's map until completed or sealed. Use the same agent name when reading the map. Delivery depends on the recipient reading the relevant page. Completed tasks retain the latest ten per tablet.
- **Sealing** · Sealing hides a tablet from the default map. Explicit search still includes it. Opening a tablet through MCP or the CLI unseals it. Clients sharing a Cera home share access.

---

## Only 4 MCP Tools

| Tool | Purpose |
|---|---|
| `cera_map` | Read the index, resume a project, check changes or search. In lite mode pass `full: true` to enable the other tools. |
| `cera_open` | Open and warm a single tablet (optional cold archive tail) |
| `cera_save` | Append one note or a batch of the same kind (optional `resolveId` to archive finished notes) |
| `cera_handoff` | Assign, list, claim, release or complete tasks |

---

## Supported Agents

`cera init` auto-detects and safely links (with `.cera.bak` backups and clean `cera unlink` support):

- **Claude Code** (`~/.claude.json` + `~/.claude/CLAUDE.md`)
- **Claude Desktop** (`claude_desktop_config.json`)
- **Codex** (`~/.codex/config.toml` + `~/.codex/AGENTS.md`)
- **Cursor** (`~/.cursor/mcp.json` + `~/.cursor/rules/cera.mdc`)
- **Antigravity** (`~/.gemini/config/mcp_config.json` + `~/.gemini/GEMINI.md`)
- **Gemini CLI** (`~/.gemini/settings.json` + `~/.gemini/GEMINI.md`)
- **Windsurf** (`~/.codeium/windsurf/mcp_config.json`)

Plus standard stdio MCP & CLI (`cera map`, `cera open`, `cera save`, `cera handoff`) for any other tool.

---

## License

MIT
