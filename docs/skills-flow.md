# Skill flow

My AI presents one local skill as one item. The content is a normal skill folder with `SKILL.md` and any supporting files. My AI does not define a new skill format.

```mermaid
flowchart LR
  A[One source folder<br/>SKILL.md + supporting files] --> B[My AI library]
  B --> C[Category and search metadata<br/>~/.my-ai/library.json]
  A -. folder link if enabled .-> D[~/.claude/skills/name]
  A -. folder link if enabled .-> E[~/.agents/skills/name]
  D --> F[Claude Code]
  E --> G[Codex]
```

## The user's path through the app

1. **Discover.** My AI reads the personal skill directories that Claude Code and Codex already use. It shows where a skill exists and which agent can load it. Files owned by another installer remain untouched.
2. **Choose a source.** Create a skill in `~/.my-ai/skills/`, link an existing folder or collection in place, or choose **Manage this skill** for a personal skill already installed in an agent directory. In that last case, My AI moves the folder once into its local library and leaves a folder link at the old location.
3. **Organize.** Give the skill a category in My AI. Categories and search terms are display metadata in `~/.my-ai/library.json`; they are not inserted into `SKILL.md` and do not alter how either agent decides to invoke a skill.
4. **Choose agents.** Turn Claude and Codex on or off separately. My AI adds or removes a folder link in each agent's personal skills directory. The source folder remains one folder. A same-name skill already occupying a destination blocks activation until the conflict is resolved.
5. **Edit.** Edit the shared `SKILL.md` once. My AI rejects a stale edit, saves the previous text in a local backup, writes the source, and verifies the result. Enabled agents see the updated source through their links.
6. **Check in the agent.** Claude Code can pick up local skill file changes during a session; `/reload-skills` is available if needed. Codex may need a new session or refresh depending on the installed version. My AI reports file placement, not a guarantee that a running agent will invoke a skill.

| Source choice | What happens to the original | Claude enabled | Codex enabled |
| --- | --- | --- | --- |
| New skill | Created once under `~/.my-ai/skills/` | Folder link under `~/.claude/skills/` | Folder link under `~/.agents/skills/` |
| Existing personal skill | Moved once into the My AI library; old path becomes a link | Link is present or removed | Link is present or removed |
| Existing collection | Stays in its original folder; My AI records the source path locally | Link is added or removed | Link is added or removed |

Only `SKILL.md` text backups make additional copies, for recovery. The provider installations are directory links. My AI does not synchronize copied skill trees.

## What the switches mean

An **on** switch means a skill folder is present in that agent's personal discovery directory. An **off** switch means My AI's link is absent there. Project skills, plugin skills, account-synced Claude skills, enterprise settings, and another installer can still make a same-named or equivalent skill available in a particular session. My AI shows observed personal skills but does not silently remove files owned by those other sources.

For a managed Codex skill, turning it off also removes a matching symbolic link in the older `~/.codex/skills/` location. My AI checks that the link points to the same source before removing it. A different skill in that location remains untouched and blocks the switch until the conflict is resolved.

Claude and Codex have different supported frontmatter and invocation behavior. The same source text is preserved verbatim. My AI does not translate provider-specific instructions or claim they have identical effects.

## Portability and privacy

The repository contains no library manifest or personal skills. At runtime, My AI derives the current user's home directory and writes its manifest under that user's home. A linked collection's absolute path stays in the local manifest only. The repository uses generic provider paths and synthetic homes in tests.

## References

- [Claude Code skills: locations and folder symlinks](https://code.claude.com/docs/en/skills)
- [OpenAI's personal and project skill installation paths](https://developers.openai.com/api/reference/cli)
- [Codex skill directory symlink loader discussion](https://github.com/openai/codex/issues/30795)
