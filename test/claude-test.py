"""Synthetic integration test for the Claude adapter. No personal files are read."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1] / "src/backend/claude.py"


def call(home, command, payload=None, selected=""):
    env = dict(os.environ, HOME=str(home))
    if selected:
        env["MY_AI_SELECTED_PROJECT"] = selected
    run = subprocess.run(
        ["/usr/bin/python3", "-I", str(BACKEND), command],
        input=json.dumps(payload or {}), text=True, capture_output=True, env=env, check=True
    )
    result = json.loads(run.stdout)
    assert "error" not in result, result
    return result


with tempfile.TemporaryDirectory(prefix="my-ai-claude-test-") as temp:
    home = Path(temp)
    (home / ".claude").mkdir()
    (home / "skills/core/quality/demo").mkdir(parents=True)
    (home / "skills/approvals.json").write_text("{}")
    (home / ".claude/settings.json").write_text(json.dumps({
        "model": "sonnet", "permissions": {"allow": ["Read"]}
    }))
    (home / ".claude.json").write_text(json.dumps({"mcpServers": {"demo": {}}, "projects": {}}))
    skill = home / "skills/core/quality/demo/SKILL.md"
    skill.write_text("---\nname: demo\ndescription: A sample skill\n---\nHello.\n")
    assert call(home, "read")["ok"]
    state = json.loads((home / ".claude/my-ai/state.json").read_text())
    assert state["global"]["model"] == "sonnet"
    assert state["skills"][0]["name"] == "demo"
    ops = [{"t": "set", "project": "", "key": "model", "value": "opus"},
           {"t": "text", "path": state["skills"][0]["path"],
            "base": state["skills"][0]["sha"], "body": skill.read_text() + "Changed.\n"}]
    saved = call(home, "save", {"ops": ops, "labels": ["test"]})
    assert saved["ok"] and skill.read_text().endswith("Changed.\n")
    call(home, "read")
    state = json.loads((home / ".claude/my-ai/state.json").read_text())
    assert state["global"]["model"] == "opus"
    assert call(home, "undo", {"id": saved["id"]})["ok"]
    assert json.loads((home / ".claude/settings.json").read_text())["model"] == "sonnet"
    assert skill.read_text().endswith("Hello.\n")
    codex_only = home / "codex-only-project"
    (codex_only / ".claude").mkdir(parents=True)
    call(home, "read", selected=str(codex_only))
    state = json.loads((home / ".claude/my-ai/state.json").read_text())
    assert any(p["name"] == codex_only.name for p in state["projects"])
    saved = call(home, "save", {"ops": [
        {"t": "set", "project": codex_only.name, "key": "model", "value": "sonnet"}
    ], "labels": ["test project"]}, selected=str(codex_only))
    assert json.loads((codex_only / ".claude/settings.local.json").read_text())["model"] == "sonnet"
    assert call(home, "undo", {"id": saved["id"]}, selected=str(codex_only))["ok"]
    print("Claude adapter: read, save, verify and undo passed")
