# My AI

My AI is a local desktop app for inspecting and changing Codex and Claude Code configuration. It uses the layout of the original **My Claude** artifact: a project selector, a numbered sidebar, individual skill pages, light and dark themes, and a review step before saving.

The app reads files on your computer. It does not require an AI account, run a local web server, or upload configuration. Values that look like credentials are hidden. Edits are checked against the version read from disk, backed up, written, read again, and can be undone.

## Run

Requirements: macOS, Node.js 20 or newer, npm, and `/usr/bin/python3` for the Claude adapter.

```bash
git clone https://github.com/oscarthroedsson/my-ai.git
cd my-ai
npm ci
npm start
```

To open on Codex directly:

```bash
npm start -- --provider=codex
```

To build a local macOS app bundle:

```bash
npm run pack:mac
```

The bundle is placed in `dist/mac*/My AI.app`. This first build is unsigned. macOS may require you to allow it in System Settings before opening. The source run above is the primary tested workflow.

## What is live

| Area | Codex | Claude Code |
| --- | --- | --- |
| Global model and execution settings | Read and edit selected keys in `~/.codex/config.toml` | Read and edit model, output style, and effort in `~/.claude/settings.json` |
| Project settings | Read and edit existing `.codex/config.toml` in known projects | Read and edit `.claude/settings.local.json` |
| Instructions | Read and edit global and project `AGENTS.md` | Read and edit global and project `CLAUDE.md` |
| Skills | Browse local, shared, project, and plugin skills; edit user-owned `SKILL.md` | Browse the `~/skills` organizer and standard `~/.claude/skills`; edit skill text and organizer settings where supported |
| Connections | Enable or disable configured MCP servers and plugins | Enable or disable configured MCP servers; display desktop MCP names |
| Permissions and hooks | Display selected scalar settings; other config fields remain in the file | Read permission rules and hooks; edit supported permission rules |
| Scheduled jobs | No local job editor yet | Read jobs and edit their instruction files; time and enabled state remain controlled by Claude |

Codex project configuration loads only for trusted projects. My AI shows the file and lets you edit it, but Codex decides whether to apply it. Command-line flags, profiles, managed settings, and system settings may override what is shown here. My AI does not claim to compute the effective runtime value of those layers.

Claude's organizer controls (`core`, `scoped`, `workshop`, `lab`, categories and project approvals) use the existing `~/skills` layout and `skill-sync.py`. If that organizer is absent, standard `~/.claude/skills` still appear, and their content can be edited. The organizer controls are available only for managed skills.

## How saving works

1. Change a field or skill text in the app.
2. Press **Review** and inspect the file, previous value, and new value.
3. Press **Save**. My AI rejects a stale edit if another process changed the file after it was read.
4. The app reads the files again and verifies the result. **Undo last save** restores a backup if no one changed those files since the save.

Codex backups are under `~/.codex/backups/my-ai/`. Claude backups are under `~/.claude/backups/my-ai/`. The backups may contain private configuration and are never committed to this repository.

## Scope and limitations

- This is a working first version for local configuration. It does not cover every setting exposed by either product, cloud-only settings, or credentials held in keychains.
- Codex plugin skills are visible but read-only because the plugin manager owns its cache. User and project skill files can be edited.
- Claude's `~/skills` organizer is specific to the setup from which the original My Claude artifact was built. The rest of the Claude adapter reads standard local files.
- The macOS build has not been signed or notarized. Windows and Linux packaging are not included yet.
- The app does not automatically start Codex or Claude sessions. It controls their on-disk configuration; an already running session may need to restart to pick up changes.

## Development

```bash
npm test
```

The Codex test creates a synthetic home directory and verifies TOML preservation, MCP switches, skill text, stale-write rejection, and undo. The Claude test creates a synthetic home directory and verifies read, save, and undo. Neither test copies personal configuration into the repo.

See [architecture](docs/architecture.md) for the module seams and [plan](docs/plan.md) for the next implementation steps.

## License

MIT. The Claude screen and adapter are adapted from the owner's My Claude artifact.
