# Architecture

The provider settings adapters have one small interface at the renderer-to-filesystem seam:

```text
read() -> state
save({ ops, labels }) -> verified state + undo ID
undo({ id }) -> verified state
```

The Electron main process exposes only these operations through a sandboxed preload. The renderer cannot read arbitrary files or run shell commands. Each provider has an adapter behind the same seam:

- `src/main/codex.cjs` reads TOML, skills and instructions. It edits known scalar settings, feature flags, plugin and MCP switches, and user-owned Markdown files. TOML edits preserve unrelated lines and comments.
- `src/backend/claude.py` reads Claude's JSON, skills, rules, MCP and jobs. It retains the transaction and rollback logic from the My Claude artifact.
- `src/renderer/claude.js` preserves the artifact's screen layout and interactions. `src/renderer/codex.js` uses the same visual language for Codex.

The adapters return source paths and read hashes. Save operations accept only paths and fields present in the last collected state. They verify the original hash before writing and verify the resulting file after writing. Undo checks the post-save hash so it will not overwrite a later edit.

The shared skills library is a separate module in `src/main/library.cjs`. Its interface covers discovery, a skill detail, source registration, category metadata, provider links, and text edits. It hides the filesystem differences from `src/renderer/library.js`. The source of a skill remains one folder; availability is represented by directory links in each provider's actual personal skill directory. See [skill flow](skills-flow.md).

`src/main/project.cjs` stores one selected project path in the app's local user data. Both provider views use that selection. The Claude adapter also accepts that path when it is not in Claude's project history, so a project discovered through Codex can be inspected without changing Claude's project registry. Each adapter still reads and writes only its own provider configuration.

The settings seam makes provider-specific file formats local to their adapter. The skills library has its own interface because it spans both providers while writing only provider-native skill locations.

The renderer has no network connection. Its Content Security Policy permits only local scripts and styles. The `shell.openExternal` handler opens HTTPS links in the user's browser; it does not pass local configuration to them.
