---
name: statusline
description: Add token-saver savings to the Claude Code status line
disable-model-invocation: true
---

Read `~/.claude/settings.json`.

1. If a `statusLine` already exists, store its `command` as the `chain` key in `${CLAUDE_PLUGIN_DATA}/config.json` (create or merge, keep other keys). Never delete the previous statusLine; it is chained.
2. Ask the user for confirmation, then set `statusLine` in `~/.claude/settings.json` to `{"type":"command","command":"node \"<DATA>/bin/statusline.js\""}`, where `<DATA>` is the absolute, expanded path of `${CLAUDE_PLUGIN_DATA}`.
3. Tell the user the script is copied there at the next session start (restart Claude Code once). Do not write anything before confirmation.
