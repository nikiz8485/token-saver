# Changelog

## 0.2.0 - 2026-12-16
- Model routing (delegation): SessionStart context tells the main model to act as lead and hand implementation to `token-saver:coder` (Sonnet) and searches to `token-saver:scout` (Haiku). New agents, `/token-saver:delegate [on|off]`, `TOKEN_SAVER_DELEGATE`, `delegate` config key; `check` lists the injected text; level output shows delegation state.

## 0.1.0 - 2026-12-16
- Initial release: large-file guard, repeat-read guard, Bash `cat` guard, levels, conservative savings accounting, `stats`, `check`, `level`, `statusline` commands.
