const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const TOML = require('@iarna/toml');

const home = () => process.env.MY_AI_HOME || os.homedir();
const root = () => path.join(home(), '.codex');
const configFile = () => path.join(root(), 'config.toml');
const backupRoot = () => path.join(root(), 'backups/my-ai');
const hash = data => crypto.createHash('sha256').update(data ?? '').digest('hex');
const secretPattern = /sk-[\w-]{12,}|gh[a-z]_[\w]{12,}|github_pat_\w+|xox[a-z]-[\w-]+|AKIA[A-Z0-9]{12,}|AIza[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|(?:token|secret|password|api_?key)\s*[=:]\s*["']?[^\s"']{8,}/i;
const hidden = value => secretPattern.test(value);
const displayPath = file => file.startsWith(home() + path.sep) ? '~' + file.slice(home().length) : file;
const read = async file => { try { return await fsp.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };

async function atomic(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + `.my-ai-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  let mode = 0o600;
  try { mode = (await fsp.stat(file)).mode & 0o777; } catch {}
  try { await fsp.writeFile(tmp, data, { mode }); await fsp.rename(tmp, file); }
  catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
}

function parseToml(source, file) {
  try { return source.trim() ? TOML.parse(source) : {}; }
  catch (e) { throw new Error(`${displayPath(file)} is not valid TOML: ${e.message}`); }
}

function doc(file, source) {
  const hasSecret = hidden(source);
  const body = source.length > 200000 ? source.slice(0, 200000) : source;
  return { path: displayPath(file), body: hasSecret ? '[Hidden: this file may contain a secret. Open it in your editor.]' : body,
    sha: hash(source), editable: !hasSecret && source.length <= 200000, bytes: Buffer.byteLength(source) };
}

function frontmatter(body) {
  const block = body.match(/^---\s*\n([\s\S]*?)\n---/);
  return { name: block?.[1].match(/^name:\s*(.+)$/m)?.[1]?.replace(/^['"]|['"]$/g, '') || '',
    description: block?.[1].match(/^description:\s*(.+)$/m)?.[1]?.replace(/^['"]|['"]$/g, '') || '' };
}

async function walkSkills(dir, label, maxDepth = 8) {
  const output = [], seen = new Set();
  async function visit(folder, depth) {
    if (depth > maxDepth || output.length > 600) return;
    let entries;
    try { entries = await fsp.readdir(folder, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const current = path.join(folder, entry.name);
      if (entry.name === 'SKILL.md') {
        const real = await fsp.realpath(current).catch(() => current);
        if (seen.has(real)) continue;
        seen.add(real);
        const source = await read(current), d = doc(current, source), front = frontmatter(source);
        output.push({ ...d, editable: label !== 'Plugin' && d.editable,
          name: front.name || path.basename(folder), description: front.description, source: label });
      } else if (entry.isDirectory() || entry.isSymbolicLink()) {
        const real = await fsp.realpath(current).catch(() => current);
        if (seen.has(real)) continue;
        seen.add(real);
        await visit(current, depth + 1);
      }
    }
  }
  await visit(dir, 0);
  return output;
}

async function knownProjects(config) {
  const names = new Set(Object.keys(config.projects || {}));
  try {
    const claude = JSON.parse(await read(path.join(home(), '.claude.json')) || '{}');
    Object.keys(claude.projects || {}).forEach(name => names.add(name));
  } catch {}
  const out = [];
  for (const file of names) {
    if (!path.isAbsolute(file)) continue;
    try { if (!(await fsp.stat(file)).isDirectory()) continue; } catch { continue; }
    const docs = [];
    for (const name of ['AGENTS.md', '.codex/AGENTS.md']) {
      const target = path.join(file, name);
      if (fs.existsSync(target)) docs.push(doc(target, await read(target)));
    }
    const localConfig = path.join(file, '.codex/config.toml');
    const projectConfig = await read(localConfig);
    const skills = await walkSkills(path.join(file, '.agents/skills'), 'Project');
    out.push({ name: path.basename(file), path: file, docs, skills,
      config: projectConfig ? settings(parseToml(projectConfig, localConfig), localConfig) : null,
      configSha: hash(projectConfig) });
    if (out.length >= 200) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const scalarKeys = [
  ['model', 'Model'], ['model_reasoning_effort', 'Reasoning effort'],
  ['service_tier', 'Service tier'], ['model_verbosity', 'Verbosity'],
  ['web_search', 'Web search'], ['approval_policy', 'Approval policy'],
  ['sandbox_mode', 'Sandbox mode'], ['model_reasoning_summary', 'Reasoning summary']
];
function settings(config, file) {
  const all = [];
  function visit(value, segments = []) {
    if (all.length >= 2000) return;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [key, nested] of Object.entries(value)) visit(nested, [...segments, key]);
      return;
    }
    const key = segments.join('.');
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    const sensitive = /(?:^|\.)(?:env|token|secret|password|credential|api_key|auth)(?:\.|$)/i.test(key) || hidden(raw);
    all.push({ key, value: sensitive ? '••• hidden' : raw.slice(0, 300), sensitive });
  }
  visit(config);
  return {
    scalars: scalarKeys.map(([key, label]) => ({ key, label,
      value: typeof config[key] === 'string' ? (hidden(config[key]) ? '••• hidden' : config[key]) : '', source: displayPath(file) })),
    features: Object.entries(config.features || {}).filter(([, value]) => typeof value === 'boolean')
      .map(([name, enabled]) => ({ name, enabled })),
    plugins: Object.entries(config.plugins || {}).map(([name, p]) => ({ name, enabled: p?.enabled !== false })),
    mcp: Object.entries(config.mcp_servers || {}).map(([name, server]) => ({
      name, enabled: server?.enabled !== false, transport: server?.command ? 'stdio' : server?.url ? 'HTTP' : 'unknown'
    })), all
  };
}

async function latestBackup() {
  let dirs;
  try { dirs = await fsp.readdir(backupRoot()); } catch { return null; }
  for (const id of dirs.sort().reverse()) {
    try { const m = JSON.parse(await read(path.join(backupRoot(), id, 'manifest.json'))); if (!m.undone) return { id, time: m.time, labels: m.labels }; } catch {}
  }
  return null;
}

async function collect() {
  const file = configFile(), source = await read(file), config = parseToml(source, file);
  const docs = [];
  for (const name of ['AGENTS.md']) {
    const target = path.join(root(), name);
    if (fs.existsSync(target)) docs.push(doc(target, await read(target)));
  }
  const skills = [...await walkSkills(path.join(root(), 'skills'), 'Codex'),
    ...await walkSkills(path.join(home(), '.agents/skills'), 'Shared'),
    ...await walkSkills(path.join(root(), 'plugins/cache'), 'Plugin', 9)];
  const unique = [...new Map(skills.map(s => [s.path, s])).values()];
  return { provider: 'codex', configPath: displayPath(file), configSha: hash(source),
    global: settings(config, file), docs, skills: unique, projects: await knownProjects(config), last: await latestBackup() };
}

function sectionMatches(header, section) {
  try {
    const parsed = TOML.parse(header + '\n__myai_marker = true');
    let current = parsed;
    for (const part of section) current = current?.[part];
    return current?.__myai_marker === true;
  } catch { return false; }
}

function setToml(source, section, key, value) {
  const lines = source.split('\n');
  const header = /^\s*\[[^\]]+\]\s*(?:#.*)?$/;
  let begin = 0, end = lines.length;
  if (section.length) {
    begin = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!header.test(lines[i])) continue;
      if (begin >= 0) { end = i; break; }
      if (sectionMatches(lines[i], section)) begin = i + 1;
    }
    if (begin < 0) {
      if (source && !source.endsWith('\n')) lines.push('');
      lines.push(`[${section.map((part, i) => i === 0 ? part : JSON.stringify(part)).join('.')}]`);
      begin = lines.length; end = begin;
    }
  } else {
    const first = lines.findIndex(line => header.test(line));
    end = first < 0 ? lines.length : first;
  }
  const assignment = new RegExp(`^(\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*)(?:[^#]*?)(\\s*(?:#.*)?)$`);
  let found = false;
  for (let i = begin; i < end; i++) {
    if (assignment.test(lines[i])) { lines[i] = lines[i].replace(assignment, (_match, prefix, suffix) => prefix + value + suffix); found = true; break; }
  }
  if (!found) lines.splice(end, 0, `${key} = ${value}`);
  return lines.join('\n').replace(/\n*$/, '\n');
}

function resolveKnown(display, state) {
  const all = [...state.docs, ...state.skills,
    ...state.projects.flatMap(project => [...project.docs, ...project.skills])];
  const found = all.find(d => d.path === display);
  if (!found || !found.editable) throw new Error(`${display} cannot be edited here.`);
  return display.startsWith('~/') ? path.join(home(), display.slice(2)) : display;
}

async function save(request) {
  const ops = request?.ops;
  if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw new Error('No valid changes to save.');
  const state = await collect(), changes = new Map();
  for (const op of ops) {
    if (!op || !['setting', 'toggle', 'text'].includes(op.type)) throw new Error('Unsupported change.');
    if (op.type === 'text') {
      const file = resolveKnown(op.path, state), before = await read(file);
      if (hash(before) !== op.base) throw new Error(`${op.path} changed after you opened it. Reload first.`);
      if (typeof op.body !== 'string' || op.body.length > 200000 || hidden(op.body)) throw new Error('Text is too large or contains a possible secret.');
      changes.set(file, { before, after: op.body });
      continue;
    }
    const file = op.project ? state.projects.find(p => p.path === op.project)?.path + '/.codex/config.toml' : configFile();
    if (!file || file.startsWith('undefined')) throw new Error('Unknown project.');
    const before = changes.get(file)?.before ?? await read(file);
    if (hash(before) !== op.base) throw new Error(`${displayPath(file)} changed after you opened it. Reload first.`);
    let section = [], key, value;
    if (op.type === 'setting') {
      if (!scalarKeys.some(([k]) => k === op.key) || typeof op.value !== 'string' || op.value.length > 120 || hidden(op.value)) throw new Error('Invalid setting.');
      key = op.key; value = JSON.stringify(op.value);
    } else {
      if (!['plugins', 'mcp_servers', 'features'].includes(op.group) || typeof op.name !== 'string' || !op.name || typeof op.enabled !== 'boolean') throw new Error('Invalid toggle.');
      section = op.group === 'features' ? ['features'] : [op.group, op.name];
      key = 'enabled'; value = String(op.enabled);
      if (op.group === 'features') key = op.name;
      const parsed = parseToml(before, file);
      if (op.group === 'features' ? !(op.name in (parsed.features || {})) : !(op.name in (parsed[op.group] || {}))) throw new Error('Unknown item.');
    }
    const current = changes.get(file)?.after ?? before;
    const after = setToml(current, section, key, value);
    parseToml(after, file);
    changes.set(file, { before, after });
  }
  const changed = [...changes].filter(([, x]) => x.before !== x.after);
  if (!changed.length) throw new Error('Nothing changed.');
  for (const [file, value] of changed) if (hash(await read(file)) !== hash(value.before)) throw new Error(`${displayPath(file)} changed during review. Reload first.`);
  const id = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + crypto.randomBytes(3).toString('hex');
  const dir = path.join(backupRoot(), id);
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  const files = [];
  try {
    for (let i = 0; i < changed.length; i++) {
      const [file, value] = changed[i];
      await fsp.writeFile(path.join(dir, String(i)), value.before, { mode: 0o600 });
      files.push({ path: file, copy: String(i), before: hash(value.before), after: hash(value.after), existed: fs.existsSync(file) });
    }
    for (const [file, value] of changed) await atomic(file, value.after);
    for (const f of files) if (hash(await read(f.path)) !== f.after) throw new Error(`${displayPath(f.path)} did not verify after saving.`);
    await atomic(path.join(dir, 'manifest.json'), JSON.stringify({ time: Date.now(), labels: request.labels || [], files, undone: false }, null, 2));
  } catch (e) {
    for (const f of files) {
      if (!f.existed) await fsp.rm(f.path, { force: true });
      else await atomic(f.path, await read(path.join(dir, f.copy)));
    }
    throw e;
  }
  return { ok: true, id, state: await collect() };
}

async function undo(request) {
  const id = request?.id;
  if (typeof id !== 'string' || !/^\d{14}-[a-f0-9]{6}$/.test(id)) throw new Error('Unknown save.');
  const manifestFile = path.join(backupRoot(), id, 'manifest.json');
  const m = JSON.parse(await read(manifestFile) || 'null');
  if (!m || m.undone) throw new Error('This save is already undone or does not exist.');
  for (const file of m.files) if (hash(await read(file.path)) !== file.after) throw new Error(`${displayPath(file.path)} changed after saving. Undo stopped.`);
  const postSave = new Map();
  for (const file of m.files) postSave.set(file.path, await read(file.path));
  try {
    for (const file of m.files) {
      if (!file.existed) await fsp.rm(file.path, { force: true });
      else await atomic(file.path, await read(path.join(backupRoot(), id, file.copy)));
    }
  } catch (error) {
    for (const [file, contents] of postSave) await atomic(file, contents);
    throw error;
  }
  m.undone = true;
  await atomic(manifestFile, JSON.stringify(m, null, 2));
  return { ok: true, state: await collect() };
}

async function handle(command, request) {
  if (command === 'read') return collect();
  if (command === 'save') return save(request);
  if (command === 'undo') return undo(request);
  throw new Error('Unsupported command.');
}
module.exports = { handle, collect, setToml };
