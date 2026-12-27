const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const home = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'my-ai-library-'));
process.env.MY_AI_HOME = home;
const library = require('../src/main/library.cjs');
const skill = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

test('one skill source can be switched between Claude and Codex without copies', async () => {
  try {
    const claude = path.join(home, '.claude/skills/review');
    await fs.mkdir(claude, { recursive: true });
    await fs.writeFile(path.join(claude, 'SKILL.md'), skill('review', 'Review code changes'));
    let item = (await library.handle('read')).items.find(x => x.name === 'review');
    assert.equal(item.managed, false);
    assert.deepEqual(item.providers, { claude: true, codex: false });

    await library.handle('adopt', { id: item.id });
    item = (await library.handle('read')).items.find(x => x.name === 'review');
    assert.equal(item.managed, true);
    assert.equal((await fs.lstat(claude)).isSymbolicLink(), true);
    const source = await fs.realpath(claude);
    assert.equal(source, await fs.realpath(path.join(home, '.my-ai/skills/review')));

    await library.handle('provider', { id: item.id, provider: 'codex', enabled: true });
    const codex = path.join(home, '.agents/skills/review');
    assert.equal(await fs.realpath(codex), source);
    item = (await library.handle('read')).items.find(x => x.id === item.id);
    assert.deepEqual(item.providers, { claude: true, codex: true });

    await library.handle('category', { id: item.id, category: 'Engineering' });
    let detail = await library.handle('detail', { id: item.id });
    assert.equal(detail.category, 'Engineering');
    await library.handle('text', { id: item.id, baseSha: detail.sha, body: skill('review', 'Review code changes') + '\nUse a focused checklist.\n' });
    assert.match(await fs.readFile(path.join(codex, 'SKILL.md'), 'utf8'), /focused checklist/);
    await assert.rejects(library.handle('text', { id: item.id, baseSha: detail.sha, body: skill('review', 'Stale content') }), /changed since you opened/);
    assert.equal((await fs.readdir(path.join(home, '.my-ai/backups'))).length, 1);
    await library.handle('provider', { id: item.id, provider: 'claude', enabled: false });
    await assert.rejects(fs.lstat(claude), { code: 'ENOENT' });
    assert.equal((await library.handle('read')).items.find(x => x.id === item.id).providers.codex, true);
  } finally { await fs.rm(home, { recursive: true, force: true }); }
});

test('a same-name provider skill blocks a new link without changing either source', async () => {
  const thirdHome = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-conflict-'));
  process.env.MY_AI_HOME = thirdHome;
  try {
    await library.handle('create', { name: 'review', description: 'Review a change', category: 'Quality' });
    const item = (await library.handle('read')).items.find(x => x.managed && x.name === 'review');
    const other = path.join(thirdHome, '.claude/skills/review');
    await fs.mkdir(other, { recursive: true });
    await fs.writeFile(path.join(other, 'SKILL.md'), skill('review', 'Different source'));
    await assert.rejects(library.handle('provider', { id: item.id, provider: 'claude', enabled: true }), /different skill/);
    assert.equal((await fs.lstat(other)).isDirectory(), true);
    assert.match(await fs.readFile(path.join(other, 'SKILL.md'), 'utf8'), /Different source/);
    assert.equal((await library.handle('read')).items.find(x => x.id === item.id).category, 'Quality');
  } finally { await fs.rm(thirdHome, { recursive: true, force: true }); }
});

test('a collection is registered in place and keeps its folder categories', async () => {
  const secondHome = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-collection-'));
  process.env.MY_AI_HOME = secondHome;
  try {
    const folder = path.join(secondHome, 'collection/core/writing/outline');
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'SKILL.md'), skill('outline', 'Outline a document'));
    await library.handle('import', { source: path.join(secondHome, 'collection') });
    const item = (await library.handle('read')).items.find(x => x.name === 'outline');
    assert.equal(item.managed, true);
    assert.equal(item.category, 'writing');
    assert.equal((await fs.lstat(folder)).isDirectory(), true);
    await library.handle('provider', { id: item.id, provider: 'claude', enabled: true });
    assert.equal(await fs.realpath(path.join(secondHome, '.claude/skills/outline')), await fs.realpath(folder));
    await assert.rejects(fs.lstat(path.join(secondHome, '.my-ai/skills/outline')), { code: 'ENOENT' });
  } finally { await fs.rm(secondHome, { recursive: true, force: true }); }
});

test('disabling a managed Codex skill removes its matching legacy link too', async () => {
  const legacyHome = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-legacy-'));
  process.env.MY_AI_HOME = legacyHome;
  try {
    await library.handle('create', { name: 'review', description: 'Review a change', category: '' });
    const item = (await library.handle('read')).items.find(x => x.name === 'review');
    const legacy = path.join(legacyHome, '.codex/skills/review');
    await fs.mkdir(path.dirname(legacy), { recursive: true });
    await fs.symlink(path.join(legacyHome, '.my-ai/skills/review'), legacy, 'dir');
    await library.handle('provider', { id: item.id, provider: 'codex', enabled: true });
    await library.handle('provider', { id: item.id, provider: 'codex', enabled: false });
    assert.equal((await library.handle('read')).items.find(x => x.id === item.id).providers.codex, false);
    await assert.rejects(fs.lstat(legacy), { code: 'ENOENT' });
    await assert.rejects(fs.lstat(path.join(legacyHome, '.agents/skills/review')), { code: 'ENOENT' });
  } finally { await fs.rm(legacyHome, { recursive: true, force: true }); }
});
