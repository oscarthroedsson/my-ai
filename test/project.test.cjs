const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createProjectSelection } = require('../src/main/project.cjs');

test('one project choice is normalized and survives a new app instance', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'my-ai-project-'));
  const file = path.join(home, '.my-ai/selection.json');
  try {
    const first = createProjectSelection(home, file);
    assert.equal(await first.get(), '');
    assert.equal(await first.set('~/work/example'), path.join(home, 'work/example'));
    assert.equal(await createProjectSelection(home, file).get(), path.join(home, 'work/example'));
    await assert.rejects(first.set('relative/project'), /absolute project path/);
    assert.equal(await first.set(''), '');
    assert.equal(await createProjectSelection(home, file).get(), '');
    await fs.writeFile(file, '{broken');
    assert.equal(await createProjectSelection(home, file).get(), '');
  } finally { await fs.rm(home, { recursive: true, force: true }); }
});
