# token-saver

A Claude Code plugin that saves tokens without restricting you, and measures the savings conservatively. Node >= 20, no dependencies, no network access.

- Large-file guard: a whole-file `Read` (or `cat file`) above a size threshold is declined once, with an outline (line numbers of functions, classes, headings) so Claude can read only the ranges it needs.
- Repeat-read guard: reading the same unchanged file range again in the same session is declined once with a short note.
- Model routing: the expensive main model acts as lead (plans, decides, reviews) and hands implementation and searches to cheaper subagents (Sonnet, Haiku).
- Honest numbers: every decline is logged locally, and `/token-saver:stats` shows what was saved and how it was computed.

Every guard fails open (any error means the tool call proceeds) and every decline can be overridden by repeating the identical call.

## Install

```
/plugin marketplace add nikiz8485/token-saver
/plugin install token-saver@token-saver
```

## Levels

Set with `/token-saver:level <name>`, the file `${CLAUDE_PLUGIN_DATA}/config.json` (`{"level":"normal"}`) or the environment variable `TOKEN_SAVER_LEVEL` (which wins). Default: `normal`.

| | off | low | normal | high |
|---|---|---|---|---|
| large-file guard threshold (estimated tokens of whole file) | - | 20000 | 8000 | 3000 |
| repeat-read guard | - | on | on | on |
| Bash `cat/less/more <file>` guard | - | off | on | on |

## Model routing (delegation)

On session start (main session only, not in subagents) the plugin injects this text as additional context:

> token-saver model routing: You are the lead. Do planning, architecture, hard bugs and reviews yourself. Hand implementation of a settled plan, file searches, test runs and mechanical edits to subagents on cheaper models: token-saver:coder (Sonnet) to write or change code, token-saver:scout (Haiku) to find and summarize. Give each a short complete brief (goal, files, rules, report format). Use an Opus subagent only for genuinely hard parts. Read the diff of every subagent before calling the work done. Do tiny one-step changes (one line, one command) yourself.

Two agents ship with the plugin:

- `token-saver:coder` (model `sonnet`): implements a clearly scoped, already planned change and runs the tests named in the brief.
- `token-saver:scout` (model `haiku`, tools Read, Grep, Glob, Bash): read-only search and summaries.

Turn it off with `/token-saver:delegate off`, the config key `{"delegate":false}`, the environment variable `TOKEN_SAVER_DELEGATE=0` (which wins), or level `off` (the default follows the level). It takes effect in the next session.

Cost: about 141 tokens per session for the injected text (ceil(chars / 4)), plus the name and description of the two agents (about 52 tokens). `/token-saver:check` lists both.

Limit: these are instructions, and Claude decides whether to follow them. The savings from routing are not measured and not included in `/token-saver:stats`.

## Commands

- `/token-saver:stats` - savings today / 7 days / all time, by kind, denies and overrides, and the share of the current session's tokens.
- `/token-saver:check` - fixed per-session overhead (CLAUDE.md files and imports, auto memory, plugin skill/agent/command descriptions, MCP server names), sorted by estimated tokens, with the top 3 items to trim. Read-only.
- `/token-saver:level [off|low|normal|high]` - show or set the level.
- `/token-saver:delegate [on|off]` - show or set model routing.
- `/token-saver:statusline` - add the savings to your status line (see below).

All five are user-only (`disable-model-invocation`), so they add nothing to Claude's context.

## How savings are counted

Events go to `${CLAUDE_PLUGIN_DATA}/events.jsonl` (fallback `~/.claude/token-saver-data`). Each line: `ts, session, agent, kind (large-file | repeat | bash-cat | followup), path_hash, est_tokens, reason_tokens, status`.

- Token estimate: bytes / 4, rounded up. A range read is estimated as the whole-file estimate times the fraction of lines read (default limit 2000 lines).
- Saving of a deny = `min(est, 25000) - ceil(reason_chars / 4)`, never below 0. 25000 is the Read tool's per-call cap.
- If you or Claude repeat the identical call (override), the saving of that deny is 0.
- Large-file follow-up: after a large-file deny, later partial reads of the same file in the same session (same agent) subtract their estimated tokens from that deny's saving, floor 0.
- Repeat deny: the recorded estimate of that range minus the reason tokens.
- Not counted: the avoided content would also have been re-sent as context in every later turn. Only the direct tokens are counted, so real savings are higher; the numbers under-report on purpose.
- Session percentage in `stats`: `saved / (processed + saved)`, where processed is the sum of `input + cache_creation + output` tokens (cache re-reads are left out, because savings are also counted only once) of the session transcript, deduplicated by `requestId`.

Privacy: only 12-character SHA-1 prefixes of paths are stored (events and state), never raw paths or file contents. Everything stays on your machine; the plugin makes no network requests. State files older than 7 days are deleted.

Scope: state is kept per session and per agent (subagents start with an empty context and are tracked separately). Records are cleared on SessionStart with source `startup`, `clear` or `compact`.

## Status line

Run `/token-saver:statusline`. Claude Code plugins cannot ship a status line, so the skill writes it into `~/.claude/settings.json` after asking you. If you already have one, its command is kept as `chain` in `config.json` and printed first (`your line | token-saver: saved ≈12.3k`). The script is copied to `${CLAUDE_PLUGIN_DATA}/bin/` on session start so the path survives plugin updates.

When the status line payload contains `rate_limits.five_hour.used_percentage`, it also shows `(≈N% of 5h limit, est.)` with `N = used_percentage * saved / (session_tokens + saved)`. It is shown only when the session's own token count is known from its transcript.

## Limits and caveats

- All token numbers are estimates (bytes / 4), labelled with "≈".
- The repeat-read guard cannot see Esc-Esc rewinds or edits outside Claude Code that keep mtime and size; use the retry (repeat the call) in that case.
- The 5h-limit percentage is a rough estimate that assumes this session drove the 5h usage.
- Only text files up to 256 KB are considered (Claude Code refuses larger whole files itself); images, PDFs, notebooks, archives and files with NUL bytes are never blocked.
- `check` cannot measure MCP tool definitions offline and lists server names only. Skills with `disable-model-invocation` are not counted, since their descriptions are not loaded.

## Example output

Real output, produced by feeding the hook the same JSON Claude Code sends, on files from npm's own source tree. What Claude sees when it tries to read a large file whole (first lines of the outline):

```
token-saver: diff.js is large (84068 bytes, 1782 lines, ~21017 tokens). Outline:
  L7: class Diff {
  L28: const done = (value) => {
  L72: const execEditLength = () => {
  L261: class CharacterDiff extends Diff {
  L264: function diffChars(oldStr, newStr, options) {
  L268: function longestCommonPrefix(str1, str2) {
  ...
Read only the ranges you need (offset/limit) or use Grep. To read the whole file anyway, repeat the exact same Read call.
```

`/token-saver:stats` after Claude then read 80 lines of that file, and re-read an unchanged smaller file:

```
token-saver stats (level: normal, estimates: bytes/4)
saved today:      ≈22.8k tokens
saved last 7 days: ≈22.8k tokens
saved all time:   ≈22.8k tokens
denies: 2, overridden by retry: 0
  large-file: 1 denies, ≈19.2k tokens saved
  repeat: 1 denies, ≈3.6k tokens saved

Only direct tokens are counted; re-sending in later turns is not, so real savings are higher.
```

The large-file saving is 21017 minus the outline's own size minus the 80 lines read afterwards.

## Uninstall

```
/plugin uninstall token-saver@token-saver
```

If you enabled the status line, remove the `statusLine` entry from `~/.claude/settings.json` (restore your previous command, stored as `chain` in `config.json`). Data lives in `${CLAUDE_PLUGIN_DATA}` and can be deleted.

## License

MIT
