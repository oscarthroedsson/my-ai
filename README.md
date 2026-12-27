# My AI

<img src="assets/icon.png" alt="My AI app icon" width="96">

My AI is a local desktop app for inspecting and changing Codex and Claude Code configuration. The shared skills library gives each skill one source folder, local categories, search, and separate Claude and Codex availability switches. The provider views retain the layout of the original **My Claude** artifact.

The app reads files on your computer. It does not require an AI account, run a local web server, or upload configuration. Values that look like credentials are hidden. Provider configuration edits are checked against the version read from disk, backed up, verified after saving, and can be undone. Skill text edits keep a local backup. **Only managed skills share one source between Claude and Codex; model, MCP, permission, and instruction settings remain provider-specific.**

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

To open on Claude directly, use `npm start -- --provider=claude`. The default opens the shared skills library.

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
| Skills | Shared library links one source into `~/.agents/skills`; provider view also shows project and plugin skills | Shared library links the same source into `~/.claude/skills`; provider view also shows its existing skill sources |
| Connections | Enable or disable configured MCP servers and plugins | Enable or disable configured MCP servers; display desktop MCP names |
| Permissions and hooks | Display selected scalar settings; other config fields remain in the file | Read permission rules and hooks; edit supported permission rules |
| Scheduled jobs | No local job editor yet | Read jobs and edit their instruction files; time and enabled state remain controlled by Claude |

Codex project configuration loads only for trusted projects. My AI shows the file and lets you edit it, but Codex decides whether to apply it. Command-line flags, profiles, managed settings, and system settings may override what is shown here. My AI does not claim to compute the effective runtime value of those layers.

The shared library uses the normal personal skill directories documented by the providers. It can register an existing collection without copying it. Optional organizer controls inherited from the earlier Claude artifact appear only when that organizer is installed; they are not required for the shared library.

## One source, two agents

- **New skill:** My AI creates one skill folder under `~/.my-ai/skills/`. Enable Claude, Codex, or both to create directory links in their personal skill directories.
- **Existing agent skill:** The library first shows it without changing it. **Manage this skill** moves the folder once into the My AI library and leaves a link at the old location. You can then change either provider switch.
- **Existing collection:** **Link collection** registers each skill folder where it already lives. It does not copy the files. Folder structure supplies initial category suggestions; categories can be edited in My AI.

Categories live in the local `~/.my-ai/library.json` manifest. The skill content remains standard `SKILL.md` plus supporting files. See the [skill flow](docs/skills-flow.md) for the exact file operations and provider caveats.

The selected project is stored locally in My AI and follows you between the Claude and Codex views. If a project is known to only one provider, the other view can still inspect its own project files there. This does not translate or synchronize provider settings.

## How saving works

1. Change a field or skill text in the app.
2. Press **Review** and inspect the file, previous value, and new value.
3. Press **Save**. My AI rejects a stale edit if another process changed the file after it was read.
4. The app reads the files again and verifies the result. **Undo last save** restores a backup if no one changed those files since the save.

Codex backups are under `~/.codex/backups/my-ai/`. Claude backups are under `~/.claude/backups/my-ai/`. The backups may contain private configuration and are never committed to this repository.

## Scope and limitations

- This is a working first version for local configuration. It does not cover every setting exposed by either product, cloud-only settings, or credentials held in keychains.
- Codex plugin skills are visible but read-only because the plugin manager owns its cache. User and project skill files can be edited.
- Project skills and plugin or account-synced skills are not yet controlled by the shared library switches. The switches describe personal skill directory links, not every possible source in a running session.
- The older Claude organizer view is optional and specific to installations that use it. Standard Claude Code personal skills work without that organizer.
- The macOS build has not been signed or notarized. Windows and Linux packaging are not included yet.
- The app does not automatically start Codex or Claude sessions. It controls their on-disk configuration; an already running session may need to restart to pick up changes.

## Development

```bash
npm test
```

The Codex test creates a synthetic home directory and verifies TOML preservation, MCP switches, skill text, stale-write rejection, and undo. The Claude test verifies read, save, and undo. The library tests verify one source through two provider links and a collection registered without copies. No test copies personal configuration into the repo.

See [architecture](docs/architecture.md) for the module seams and [plan](docs/plan.md) for the next implementation steps.

## License

MIT. The Claude screen and adapter are adapted from the owner's My Claude artifact.
