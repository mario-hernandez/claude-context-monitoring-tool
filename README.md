<div align="center">

<img src="screenshot-after-refactor.png" alt="Live timeline of a Claude Code session — main agent + parallel subagents, color-coded tool calls, real context window meter" />

# claude-context-monitoring-tool

**See your Claude Code session like it's DevTools.**

A live, vertical git-graph of every tool call your main agent and subagents are running. Real context window meter that knows you're on Opus 1M. Zero dependencies. One Python file and three static assets.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Python: 3.10+](https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Dependencies: zero](https://img.shields.io/badge/deps-zero-brightgreen.svg)](#)
[![Claude Code: 2.1+](https://img.shields.io/badge/Claude%20Code-2.1%2B-d97757)](https://docs.claude.com/en/docs/claude-code/overview)

</div>

---

## The problem nobody talks about

Long Claude Code sessions get noisy. You ask for a refactor, the model fires fifty tool calls, spawns three subagents in parallel, and now your context window holds 80k tokens of `grep` output you'll never read.

Worse: if you're running **Claude Opus 4.7 with the 1M context window**, every existing monitor lies to you. They hardcode the limit at 200,000 tokens. You're at 18% real usage and your dashboard screams 90%.

You can't see what's happening. You can't trust what you see. You compact too early, or too late, and important context evaporates either way.

## What you get

A **persistent, local-first dashboard** that reads your session transcripts directly from `~/.claude/projects/` and renders them as a live timeline. No telemetry. No daemons phoning home. No npm install pulling 600 transitive dependencies.

- **Vertical git-graph timeline** — main agent on the left, every subagent branching into its own column the moment a `Task` call fires. You can see at a glance which subagent is doing what right now.
- **Tool calls color-coded by type** — Bash red, Read green, Edit/Write orange, Grep/Glob cyan, Task purple, Web yellow. You're scrolling thirty calls and you instantly know "ah, this subagent has been grep-ing for the last two minutes."
- **Real context window meter** — auto-detects whether you're on a 200K or a 1M model by reading `~/.claude/settings.json`. The bar finally tells the truth.
- **Per-subagent context breakdown** — separate token counter for each subagent in the sidebar. Spot the one that's burning your budget.
- **Cache-aware** — the meter splits `cache_read` / `cache_creation` / `input` / `output` because if you're not seeing your cache hit rate, you're not optimizing your sessions.
- **Live updates over Server-Sent Events** — sub-second latency from the moment Claude Code fires a hook to the pixel updating in your browser.

## Why this exists (and why upstream doesn't fit)

This started as a fork of the excellent [`monitoring/context-timeline`](https://github.com/davila7/claude-code-templates/tree/main/cli-tool/components/hooks/monitoring) by [Daniel "San" Ávila](https://github.com/davila7). The original idea — git-graph of subagents, zero deps, pure stdlib — is genius and unmatched in the ecosystem.

But it has two issues that make it unusable on a real workflow today:

| | Upstream | This fork |
|---|---|---|
| 1M context window | Hardcoded at 200K. Meter shows 90% when you're at 18%. | Auto-detected from `settings.json`. Meter tells the truth. |
| Frontend code | 522 lines of HTML/CSS/JS embedded inside a Python string. No syntax highlighting, no formatter, no linter. | Three normal files in `static/`. Edit them with the tools you actually use. |
| `context-timeline.py` size | 1186 lines | 749 lines |

The Opus 1M fix has been [submitted upstream](https://github.com/davila7/claude-code-templates/pull/548). This repo carries the fork-and-iterate version where every other improvement happens first.

## Quickstart

```bash
git clone https://github.com/mario-hernandez/claude-context-monitoring-tool.git
cd claude-context-monitoring-tool

# Install as a hook in any project
mkdir -p /path/to/your/project/.claude/hooks
cp -r context-timeline.py static /path/to/your/project/.claude/hooks/

# Register the hooks in that project's .claude/settings.json
# (or copy the hooks block from context-timeline.json)
```

Open a Claude Code session in that project. The dashboard pops up automatically at `http://127.0.0.1:7878`.

Or skip the hooks entirely and run the daemon by hand to inspect a specific session:

```bash
echo '{"session_id":"<your-session-uuid>","cwd":"'"$PWD"'"}' \
  | python3 context-timeline.py --server-start
```

## How it works

```
Claude Code (parent process)
        |
        | hooks fire on every tool call
        v
   one-shot Python invocation  --POST-->  127.0.0.1:7878  <-- browser
        |                                       |
        | writes WAL                            | reads JSONL directly
        v                                       v
   ~/.claude/state/                       ~/.claude/projects/<cwd>/<session>.jsonl
   context-timeline/                       <-- this is the source of truth
```

The daemon never receives tool-call payloads. Hooks just **trigger** a refresh. The daemon reads your session transcript directly from the file Claude Code is already writing, parses tokens and tool calls into a state object, and pushes the diff to your browser over SSE.

When the daemon dies, it restarts on next session and rebuilds state from the same file. There is no other source of truth. There is no replication.

## Configuration

| Variable | Effect |
|---|---|
| `CONTEXT_TIMELINE_PORT=N` | Force a specific port (default 7878, auto-fallback to 7879–7888) |
| `CONTEXT_TIMELINE_NO_BROWSER=1` | Don't auto-open a browser tab on `SessionStart` |
| `CONTEXT_TIMELINE_LIMIT=N` | Manual override of the context window limit |

## What's next

- Visual differentiation between **forked subagents** (inheriting parent context) and **blank subagents** (starting fresh) — now that `/fork` is a stable Claude Code feature.
- Native macOS notification when real usage crosses 70% of the actual model limit.
- Optional Claude Code **statusline** integration for users who don't want a browser tab open.
- Multi-session history with search and per-day token trends.
- Plugin API for custom metrics in `~/.claude/state/context-timeline/plugins/`.

## License

MIT, with dual attribution to Daniel "San" Ávila (original work, 2025) and Mario Hernández (fork and modifications, 2026). See [`LICENSE`](LICENSE).

If this saves you hours of staring at noisy sessions, a star is the cheapest way to say thanks.
