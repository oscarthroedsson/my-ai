const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const home = () => process.env.MY_AI_HOME || os.homedir();
const base = () => path.join(home(), '.my-ai');
const store = () => path.join(base(), 'skills');
const manifestFile = () => path.join(base(), 'library.json');
const roots = () => ({ codex: path.join(home(), '.agents/skills'), claude: path.join(home(), '.claude/skills') });
const legacyCodex = () => path.join(home(), '.codex/skills');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const shortPath = value => value.startsWith(home() + path.sep) ? '~' + value.slice(home().length) : value;
const validName = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(value) && value !== 'synced' && value !== 'anthropic-skills';
const validCategory = value => typeof value === 'string' && value.length <= 40 && !/[\r\n<>]/.test(value);
const secret = /sk-[\w-]{12,}|gh[a-z]_[\w]{12,}|github_pat_\w+|xox[a-z]-[\w-]+|-----BEGIN [A-Z ]*PRIVATE KEY|(?:token|secret|password|api_?key)\s*[=:]\s*["']?[^\s"']{8,}/i;

async function exists(file) { try { await fs.lstat(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
async function json(file, fallback) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; } }
async function atomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.my-ai-' + crypto.randomBytes(5).toString('hex');
  try { await fs.writeFile(tmp, data, { mode: 0o600 }); await fs.rename(tmp, file); }
  catch (error) { await fs.rm(tmp, { force: true }); throw error; }
}
async function manifest() {
  const data = await json(manifestFile(), { version: 1, categories: {}, sources: {} });
  if (data.version !== 1 || typeof data.categories !== 'object' || !data.categories || data.sources && typeof data.sources !== 'object') throw new Error('Unsupported My AI library file.');
  data.sources ||= {};
  return data;
}
async function listFolders(root) {
  try { return (await fs.readdir(root, { withFileTypes: true })).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => path.join(root, e.name)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
async function inspect(folder) {
  try {
    const real = await fs.realpath(folder);
    const stat = await fs.stat(real);
    if (!stat.isDirectory()) return null;
    const file = path.join(real, 'SKILL.md');
    const body = await fs.readFile(file, 'utf8');
    const front = body.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
    const yaml = front?.[1] || '', line = yaml.match(/^description:[ \t]*(.*)$/m);
    let description = line?.[1]?.trim() || '';
    if (/^[>|][-+]?$/.test(description)) {
      const after = yaml.slice(line.index + line[0].length).split(/\r?\n/);
      const parts = [];
      for (const next of after) {
        if (next && !/^\s/.test(next)) break;
        if (next.trim()) parts.push(next.trim());
      }
      description = parts.join(' ');
    } else description = description.replace(/^['"]|['"]$/g, '');
    return { real, name: path.basename(folder), description: description.slice(0, 320), sha: digest(body), bytes: Buffer.byteLength(body), private: secret.test(body) };
  } catch (error) { if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return null; throw error; }
}
async function collect() {
  const data = await manifest(), locations = [{ root: store(), kind: 'managed' },
    { root: roots().codex, kind: 'codex' }, { root: roots().claude, kind: 'claude' },
    { root: legacyCodex(), kind: 'codexLegacy' },
    ...Object.values(data.sources).map(folder => ({ folder, kind: 'managed' }))];
  const byReal = new Map();
  for (const location of locations) {
    for (const folder of location.folder ? [location.folder] : await listFolders(location.root)) {
      const item = await inspect(folder);
      if (!item) continue;
      let entry = byReal.get(item.real);
      if (!entry) {
        entry = { id: digest(item.real).slice(0, 24), name: item.name, description: item.description,
          source: shortPath(item.real), managed: false, category: data.categories[digest(item.real).slice(0, 24)] || 'Uncategorized',
          providers: { claude: false, codex: false }, locations: [], private: item.private, bytes: item.bytes, sha: item.sha, real: item.real };
        byReal.set(item.real, entry);
      }
      if (location.kind === 'managed') entry.managed = true;
      if (location.kind === 'codex' || location.kind === 'codexLegacy') entry.providers.codex = true;
      if (location.kind === 'claude') entry.providers.claude = true;
      entry.locations.push({ kind: location.kind, path: shortPath(folder), linked: (await fs.lstat(folder)).isSymbolicLink() });
    }
  }
  const items = [...byReal.values()].map(item => {
    if (item.managed) {
      item.name = path.basename(item.real);
      item.providers.claude = item.locations.some(loc => loc.kind === 'claude' && path.basename(loc.path) === item.name);
      item.providers.codex = item.locations.some(loc => ['codex', 'codexLegacy'].includes(loc.kind) && path.basename(loc.path) === item.name);
    }
    return { ...item, adoptable: !item.managed && item.locations.some(loc => ['claude', 'codex'].includes(loc.kind) && !loc.linked) };
  })
    .sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
  return items;
}
function publicItem(item) { const { real, ...safe } = item; return safe; }
async function read() { return { items: (await collect()).map(publicItem), roots: Object.fromEntries(Object.entries(roots()).map(([k, v]) => [k, shortPath(v)])) }; }
async function find(id) { const item = (await collect()).find(x => x.id === id); if (!item) throw new Error('Skill no longer exists. Reload the library.'); return item; }
async function detail(id) {
  const item = await find(id), body = await fs.readFile(path.join(item.real, 'SKILL.md'), 'utf8');
  return { ...publicItem(item), body: item.private || item.bytes > 200000 ? '' : body,
    editable: item.managed && !item.private && item.bytes <= 200000 };
}
async function setCategory({ id, category }) {
  await find(id);
  if (!validCategory(category)) throw new Error('Invalid category.');
  const data = await manifest();
  data.categories[id] = category.trim() || 'Uncategorized';
  await atomic(manifestFile(), JSON.stringify(data, null, 2) + '\n');
  return read();
}
async function create({ name, description, category }) {
  if (!validName(name) || typeof description !== 'string' || !description.trim() || description.length > 500 || /[\r\n]/.test(description) || !validCategory(category || '')) throw new Error('Use a lowercase skill name, one-line description and short category.');
  const target = path.join(store(), name);
  if (await exists(target)) throw new Error('That skill already exists in the library.');
  await fs.mkdir(store(), { recursive: true, mode: 0o700 });
  const body = `---\nname: ${name}\ndescription: ${JSON.stringify(description.trim())}\n---\n\n# ${name}\n\nDescribe when and how this skill should be used.\n`;
  await fs.mkdir(target);
  try { await atomic(path.join(target, 'SKILL.md'), body); }
  catch (error) { await fs.rm(target, { recursive: true, force: true }); throw error; }
  const item = await inspect(target);
  if (category) await setCategory({ id: digest(item.real).slice(0, 24), category });
  return read();
}
async function adopt({ id }) {
  const item = await find(id);
  if (item.managed) return read();
  const source = item.locations.find(x => (x.kind === 'claude' || x.kind === 'codex') && !x.linked)?.path;
  if (!source) throw new Error('Only personal Claude or Codex skills can be brought into the library.');
  const actual = source.startsWith('~/') ? path.join(home(), source.slice(2)) : source;
  if (!(await fs.lstat(actual)).isDirectory()) throw new Error('A linked skill cannot be moved into the library. Import its source folder instead.');
  if (!validName(path.basename(actual))) throw new Error('This skill name is not suitable for both providers.');
  const target = path.join(store(), path.basename(actual));
  if (await exists(target)) throw new Error('A skill with this name already exists in the library.');
  await fs.mkdir(store(), { recursive: true, mode: 0o700 });
  await fs.rename(actual, target);
  try { await fs.symlink(target, actual, 'dir'); }
  catch (error) { await fs.rename(target, actual); throw error; }
  const data = await manifest();
  const oldCategory = data.categories[id];
  if (oldCategory) { data.categories[digest(await fs.realpath(target)).slice(0, 24)] = oldCategory; delete data.categories[id]; await atomic(manifestFile(), JSON.stringify(data, null, 2) + '\n'); }
  return read();
}
async function findImportSkills(source) {
  if (!(await fs.lstat(source)).isDirectory()) throw new Error('Choose a skill folder or a collection folder.');
  const found = [], seen = new Set();
  let scanned = 0;
  async function visit(folder, depth) {
    if (depth > 5 || found.length >= 500) return;
    const real = await fs.realpath(folder);
    if (seen.has(real)) return;
    seen.add(real);
    if (await inspect(folder)) { found.push(real); return; }
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (++scanned > 3000) throw new Error('Collection is too large to scan. Choose a smaller folder.');
      if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') await visit(path.join(folder, entry.name), depth + 1);
    }
  }
  await visit(source, 0);
  if (!found.length) throw new Error('No SKILL.md files were found in this folder.');
  if (found.some(folder => !validName(path.basename(folder)))) throw new Error('A skill folder has a name that cannot be used by both agents.');
  return found;
}
async function importFolder({ source }) {
  if (typeof source !== 'string') throw new Error('Choose a skill folder.');
  const folders = await findImportSkills(source);
  if (folders.some(real => Object.values(roots()).some(root => path.dirname(real) === root) || path.dirname(real) === legacyCodex())) throw new Error('A skill is already in an agent directory. Use “Manage this skill” instead.');
  const current = await collect();
  for (const real of folders) if (current.some(item => item.managed && item.name === path.basename(real) && item.real !== real) || folders.some(other => other !== real && path.basename(other) === path.basename(real))) throw new Error(`More than one managed skill is named ${path.basename(real)}.`);
  const data = await manifest();
  for (const real of folders) {
    const id = digest(real).slice(0, 24);
    data.sources[id] = real;
    if (!data.categories[id] && path.dirname(real) !== await fs.realpath(source)) data.categories[id] = path.basename(path.dirname(real));
  }
  await atomic(manifestFile(), JSON.stringify(data, null, 2) + '\n');
  return read();
}
async function setProvider({ id, provider, enabled }) {
  if (!['claude', 'codex'].includes(provider) || typeof enabled !== 'boolean') throw new Error('Unknown provider switch.');
  const item = await find(id);
  if (!item.managed) throw new Error('Bring this skill into the library before changing its providers.');
  const target = path.join(roots()[provider], path.basename(item.real));
  const old = provider === 'codex' ? path.join(legacyCodex(), path.basename(item.real)) : null;
  if (provider === 'codex') {
    if (await exists(old) && await fs.realpath(old) !== item.real) throw new Error('A different skill with this name exists in the legacy Codex directory. Resolve that conflict first.');
  }
  if (enabled) {
    if (await exists(target)) {
      if (await fs.realpath(target) === item.real) return read();
      throw new Error(`${provider} already has a different skill with this name.`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await fs.symlink(item.real, target, 'dir');
  } else {
    const links = [target, old].filter(Boolean);
    const present = [];
    for (const link of links) {
      if (!await exists(link)) continue;
      const stat = await fs.lstat(link);
      if (!stat.isSymbolicLink() || await fs.realpath(link) !== item.real) throw new Error('This provider entry is not a link to this skill.');
      present.push(link);
    }
    const removed = [];
    try {
      for (const link of present) { await fs.unlink(link); removed.push(link); }
    } catch (error) {
      for (const link of removed) await fs.symlink(item.real, link, 'dir');
      throw error;
    }
  }
  return read();
}
async function saveText({ id, body, baseSha }) {
  const item = await find(id);
  if (!item.managed || item.private || typeof body !== 'string' || body.length > 200000 || secret.test(body)) throw new Error('This skill cannot be edited here.');
  const file = path.join(item.real, 'SKILL.md'), before = await fs.readFile(file, 'utf8');
  if (digest(before) !== baseSha) throw new Error('The skill changed since you opened it. Reload before saving.');
  if (!/^---\s*\r?\n[\s\S]*?\r?\n---/.test(body)) throw new Error('SKILL.md needs YAML frontmatter.');
  if (before === body) return detail(id);
  const backup = path.join(base(), 'backups', `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`, item.name, 'SKILL.md');
  await atomic(backup, before);
  await atomic(file, body);
  if (digest(await fs.readFile(file, 'utf8')) !== digest(body)) throw new Error('The saved skill did not verify. Previous text is in the local backup.');
  return detail(id);
}
async function handle(command, request) {
  if (command === 'read') return read();
  if (command === 'detail') return detail(request?.id);
  if (command === 'category') return setCategory(request);
  if (command === 'create') return create(request);
  if (command === 'adopt') return adopt(request);
  if (command === 'import') return importFolder(request);
  if (command === 'provider') return setProvider(request);
  if (command === 'text') return saveText(request);
  throw new Error('Unsupported library command.');
}
module.exports = { handle, collect, roots };
