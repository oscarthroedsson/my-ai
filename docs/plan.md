# My AI build plan

## Decisions carried forward from My Claude

- One project selector applies across the app.
- Skills have a list page and individual detail pages.
- The sidebar is numbered and collapsible; the interface supports light and dark themes.
- Every edit points to a real file or setting.
- Changes are reviewed, backed up, verified after saving, and undoable.
- The interface is in English. Skill content remains in its source language.
- Credentials stay hidden.

The new desktop requirement replaces the original artifact runtime. The app runs locally and adds Codex beside Claude.

## Implemented in 0.1

- Local Electron shell with sandboxed renderer and narrow IPC interface.
- Claude screen and adapter migrated from the artifact.
- Codex settings, skills, instructions, MCP servers, plugins, and project views.
- Synthetic adapter tests and an unsigned macOS app bundle.
- Public MIT-licensed repository.

## Next slices

1. Add a shared state model so both providers can be compared on the same page.
2. Show effective Codex configuration with provenance across trusted project, profile, user, managed, and system layers.
3. Add a project folder picker and nested `AGENTS.md` discovery.
4. Add safe editors for more Codex settings, hooks and rules, and Claude desktop-only settings where documented.
5. Add signed macOS builds and Windows/Linux packaging in CI.

Each slice should keep the same read → review → save → verify → undo contract.
