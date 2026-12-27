const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const adapter = require('../src/main/codex.cjs');

test('Codex settings, MCP, skill text, conflict and undo', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-codex-test-'));
  process.env.MY_AI_HOME = home;
  try {
    const root = path.join(home, '.codex');
    await fs.mkdir(path.join(root, 'skills/demo'), { recursive: true });
    await fs.writeFile(path.join(root, 'config.toml'), 'model = "old"\n# Keep this comment\n\n[mcp_servers.demo]\ncommand = "demo"\n');
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'Do good work.\n');
    await fs.writeFile(path.join(root, 'skills/demo/SKILL.md'), '---\nname: demo\ndescription: Sample skill\n---\nOriginal.\n');
    let state = await adapter.handle('read');
    assert.equal(state.global.scalars.find(x => x.key === 'model').value, 'old');
    assert.equal(state.skills.length, 1);
    const skill = state.skills[0];
    const saved = await adapter.handle('save', { ops: [
      { type: 'setting', key: 'model', value: 'new', base: state.configSha },
      { type: 'toggle', group: 'mcp_servers', name: 'demo', enabled: false, base: state.configSha },
      { type: 'text', path: skill.path, base: skill.sha, body: skill.body + 'Changed.\n' }
    ], labels: ['test'] });
    assert.equal(saved.ok, true);
    assert.match(await fs.readFile(path.join(root, 'config.toml'), 'utf8'), /# Keep this comment/);
    assert.equal(saved.state.global.mcp[0].enabled, false);
    assert.match(saved.state.skills[0].body, /Changed/);
    await assert.rejects(adapter.handle('save', { ops: [
      { type: 'setting', key: 'model', value: 'stale', base: state.configSha }
    ] }), /changed after you opened/);
    const undone = await adapter.handle('undo', { id: saved.id });
    assert.equal(undone.state.global.scalars.find(x => x.key === 'model').value, 'old');
    assert.equal(undone.state.global.mcp[0].enabled, true);
    assert.doesNotMatch(undone.state.skills[0].body, /Changed/);
  } finally {
    delete process.env.MY_AI_HOME;
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('Codex refuses unknown files and masks likely secrets', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-codex-test-'));
  process.env.MY_AI_HOME = home;
  try {
    const root = path.join(home, '.codex');
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, 'config.toml'), 'model = "safe"\n');
    await fs.writeFile(path.join(root, 'AGENTS.md'), 'api_key = "abc123456789xyz"\n');
    const state = await adapter.handle('read');
    assert.equal(state.docs[0].editable, false);
    assert.doesNotMatch(state.docs[0].body, /abc123456789xyz/);
    await assert.rejects(adapter.handle('save', { ops: [
      { type: 'text', path: '~/.ssh/id_rsa', base: '', body: 'x' }
    ] }), /cannot be edited/);
  } finally {
    delete process.env.MY_AI_HOME;
    await fs.rm(home, { recursive: true, force: true });
  }
});
