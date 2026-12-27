const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

function createProjectSelection(home, file) {
  function normalize(value) {
    if (value === '') return '';
    if (typeof value !== 'string' || value.length > 4096) throw new Error('Choose an absolute project path.');
    const expanded = value.startsWith('~/') ? path.join(home, value.slice(2)) : value;
    if (!path.isAbsolute(expanded)) throw new Error('Choose an absolute project path.');
    return path.resolve(expanded);
  }
  async function get() {
    let source;
    try { source = await fs.readFile(file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
    try { return normalize(JSON.parse(source).path); }
    catch { return ''; }
  }
  async function set(value) {
    const selected = normalize(value);
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = file + '.' + crypto.randomBytes(5).toString('hex');
    try {
      await fs.writeFile(temporary, JSON.stringify({ path: selected }) + '\n', { mode: 0o600 });
      await fs.rename(temporary, file);
    } catch (error) { await fs.rm(temporary, { force: true }); throw error; }
    return selected;
  }
  return { get, set };
}

module.exports = { createProjectSelection };
