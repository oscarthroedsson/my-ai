# Contributing

Open an issue for a bug or a missing configuration source. Include the file format and the observed behavior, but remove paths, tokens, credentials, and private instruction text.

Before a pull request, run `npm test`. Keep provider-specific parsing and writes in its adapter. UI controls must describe the exact file or setting they change, and every new write operation needs a synthetic test for save, stale-write rejection, and undo.

Do not include real `~/.codex`, `~/.claude`, or `~/skills` data in commits or fixtures.
