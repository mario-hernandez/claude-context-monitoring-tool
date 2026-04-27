<div align="center">

<img src="assets/hero.png" alt="claude-context-monitoring-tool — live git-graph timeline of every tool call your main agent and subagents are running" width="100%" />

<br><br>

[![License](https://img.shields.io/badge/license-MIT-3fb950?style=for-the-badge&labelColor=0d1117)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white&labelColor=0d1117)](https://www.python.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-zero-bc8cff?style=for-the-badge&labelColor=0d1117)](#)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-2.1+-d97757?style=for-the-badge&labelColor=0d1117)](https://docs.claude.com/en/docs/claude-code/overview)

</div>

---

## Why this exists

<img src="assets/before-after.png" alt="Before vs after — the meter goes from 89% (false alarm) to 17.9% (correct) on Opus 1M sessions" width="100%" />

Long Claude Code sessions get noisy. Subagents fire in parallel. Tool calls pile up. And if you're on **Opus 4.7 with the 1M context window**, every existing monitor lies to you — they hardcode the limit at 200K, so your meter screams "critical" while you're at 18% real usage.

This fork fixes that, and turns the dashboard into a tool you can iterate on.

---

## What you actually see

A persistent local dashboard at `http://127.0.0.1:7878`, fed by **four hooks** (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) that read your session transcripts directly from `~/.claude/projects/`. No telemetry. No phoning home. No npm install of 600 transitive dependencies.

| | What it does |
|---|---|
| **Vertical git-graph** | Main agent on the left. Every subagent branches into its own column the moment a `Task` call fires. |
| **Color-coded tool calls** | Bash red · Read green · Edit/Write orange · Grep/Glob cyan · Task purple · Web yellow. Read the timeline at a glance. |
| **Real context meter** | Auto-detects whether you're on a 200K or 1M model from `~/.claude/settings.json`. The bar finally tells the truth. |
| **Per-subagent breakdown** | Separate token counter for each subagent in the sidebar. Spot the one that's burning your budget. |
| **Cache-aware** | The meter splits `cache_read` / `cache_creation` / `input` / `output`. If you're not seeing your cache hit rate, you're not optimizing. |
| **Live SSE updates** | Sub-second latency from the moment Claude Code fires a hook to the pixel updating in your browser. |

---

## Quickstart

```bash
git clone https://github.com/mario-hernandez/claude-context-monitoring-tool.git
cd claude-context-monitoring-tool
```

Install as a hook into any project:

```bash
mkdir -p /path/to/project/.claude/hooks
cp -r context-timeline.py static /path/to/project/.claude/hooks/
# Then merge the hooks block from context-timeline.json into
# /path/to/project/.claude/settings.json (or settings.local.json).
```

Open Claude Code in that project. The dashboard pops up at `127.0.0.1:7878`.

Or run the daemon by hand against a specific session:

```bash
echo '{"session_id":"<session-uuid>","cwd":"'"$PWD"'"}' \
  | python3 context-timeline.py --server-start
```

---

## How it works

```
Claude Code (parent)
        │
        │  hooks fire on every tool call
        ▼
  one-shot Python invocation  ──POST──►  127.0.0.1:7878  ◄── browser
        │                                       │
        │ writes WAL                            │ reads JSONL directly
        ▼                                       ▼
  ~/.claude/state/                        ~/.claude/projects/<cwd>/<session>.jsonl
  context-timeline/                       ─── source of truth ───
```

The daemon never receives tool-call payloads. Hooks just **trigger** a refresh. The daemon reads your session transcript directly from the file Claude Code is already writing, parses tokens and tool calls into a state object, and pushes diffs over Server-Sent Events.

When the daemon dies (it auto-shuts down after 1h idle), it restarts on the next session and rebuilds state from the same file. There is no other source of truth. No replication.

---

## Configuration

| Variable | Effect |
|---|---|
| `CONTEXT_TIMELINE_PORT=N` | Force a specific port (default `7878`, auto-fallback `7879–7888`) |
| `CONTEXT_TIMELINE_NO_BROWSER=1` | Don't auto-open a browser tab on `SessionStart` |
| `CONTEXT_TIMELINE_LIMIT=N` | Manual override of the context window limit |

---

## Origin and what makes this fork different

This is a fork of the excellent [`monitoring/context-timeline`](https://github.com/davila7/claude-code-templates/tree/main/cli-tool/components/hooks/monitoring) by [Daniel "San" Ávila](https://github.com/davila7). The original idea — git-graph of subagents, zero deps, pure stdlib — is genius and unmatched in the ecosystem.

Two things changed here so it stops being painful to use and easy to evolve:

- **Dynamic context window detection.** Reads `~/.claude/settings.json`, looks for `[1m]` / `[1000k]` / `[200k]` in the model field, and applies the right limit. Override with `CONTEXT_TIMELINE_LIMIT=N`. The fix is [submitted upstream](https://github.com/davila7/claude-code-templates/pull/548).
- **Frontend separated from backend.** The 522 lines of HTML/CSS/JS that lived inside a Python string now live in `static/` as normal files, edited with the tools you actually use. `context-timeline.py` dropped from 1186 to 749 LOC.

Everything beyond that ships here first.

---

## What's coming

- **Visual differentiation between forked and blank subagents** — now that `/fork` is a stable Claude Code feature.
- **Native macOS notifications** when real usage crosses 70% of the actual model limit.
- **Optional statusline integration** for users who don't want a browser tab open all day.
- **Multi-session history** with search, per-day token trends, replay.
- **Plugin API** (`~/.claude/state/context-timeline/plugins/`) for custom metrics.

---

<div align="center">

<sub>MIT licensed. Original work © 2025 Daniel "San" Ávila. Fork and modifications © 2026 Mario Hernández.</sub>

<br>

<sub>If this saves you hours of staring at noisy sessions, a star is the cheapest way to say thanks.</sub>

</div>
