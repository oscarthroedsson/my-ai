# Contributing

Open an issue for a bug or a missing configuration source. Include the file format and the observed behavior, but remove paths, tokens, credentials, and private instruction text.

Before a pull request, run `npm test`. Keep provider-specific parsing and writes in its adapter. UI controls must describe the exact file or setting they change. Test each provider configuration write for save, stale-write rejection, and undo. For the skills library, test link switches in both directions and name conflicts, category persistence, and stale-write rejection plus backup for text edits.

Do not include real `~/.codex`, `~/.claude`, or `~/skills` data in commits or fixtures.
