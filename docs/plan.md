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

## Implemented in the skills library update

- One source skill folder with independent Claude and Codex availability through directory links.
- Register an existing skill collection in place, without copied skill trees.
- Move an existing personal skill once into the My AI library before taking control of its switches.
- Local categories, search, source display, and one editor for the shared `SKILL.md`.
- Small provider icons and a combined My AI app icon.
- Synthetic tests proving both links resolve to the same source.

## Implemented in the shared project update

- One local project selection follows the user between Claude and Codex views and survives app restarts.
- A project first discovered through Codex can be inspected in Claude's project view.
- The Claude skills page shows shared skills and their My AI categories before its optional legacy organizer.
- Turning off a managed skill for Codex also removes a matching legacy directory link.

## Next slices

1. Extend the shared skills library to project scope and plugin-owned skills where those providers expose safe controls.
2. Show effective Codex configuration with provenance across trusted project, profile, user, managed, and system layers.
3. Add a project folder picker and nested `AGENTS.md` discovery.
4. Add safe editors for more Codex settings, hooks and rules, and Claude desktop-only settings where documented.
5. Add signed macOS builds and Windows/Linux packaging in CI.

Each slice should keep the same read → review → save → verify → undo contract.
