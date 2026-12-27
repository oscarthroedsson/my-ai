
(() => {
const $ = q => document.querySelector(q);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let state, project = '', query = '', pending = new Map(), busy = false, editor = null;
const current = () => state?.projects.find(p => p.path === project);
const view = () => location.hash.slice(1) || 'overview';
const show = text => { const t = $('#toast'); t.textContent = text; t.hidden = false; setTimeout(() => t.hidden = true, 6000); };
const docs = () => project ? current()?.docs || [] : state?.docs || [];
const skills = () => project ? current()?.skills || [] : state?.skills || [];
const settings = () => project ? current()?.config : state?.global;
const configPath = () => project ? current()?.path + '/.codex/config.toml' : state?.configPath;
const configSha = () => project ? current()?.configSha : state?.configSha;
const isEmpty = value => value == null || value === '';
function staged(key, fallback) { return pending.has(key) ? pending.get(key).value : fallback; }
function stage(key, value, before, label, file, op) {
  if (value === before) pending.delete(key);
  else pending.set(key, { value, before, label, file, op });
  updateReview();
}
function updateReview() {
  const b = $('#review'), count = pending.size;
  b.disabled = busy || !count;
  b.textContent = busy ? 'Saving…' : count ? `Review ${count}` : 'All saved';
}
function sidebar() {
  const pages = [['overview','Overview'],['settings','Model and settings'],['instructions','Instructions'],['skills','Skills'],['connections','Connections']];
  $('#nav').innerHTML = pages.map(([route, name], i) => `<a class="side-link" href="#${route}" ${view() === route || view().startsWith(route + '/') ? 'aria-current="page"' : ''}><span class="mono mute">0${i+1}</span> ${name}</a>`).join('') +
    (state?.last ? '<button class="last" id="undo-last">↶ <span>Undo last save</span></button>' : '');
  $('#undo-last')?.addEventListener('click', () => undo(state.last.id));
}
function scope() { return `<span class="chip">${esc(current()?.name || 'All projects')}</span>`; }
function head(title, description) { return `<div class="band g"><div class="meta">${scope()}</div><h1>${esc(title)}</h1><p class="lead">${esc(description)}</p></div>`; }
function overview() {
  const s = settings(), localSkills = skills();
  return head('Your Codex, in one place', 'Read the configuration on this computer, review changes, and save them back to the real files.') +
    `<div class="band overview"><div class="summary"><article><strong>${localSkills.length}</strong><span>skills</span></article><article><strong>${s?.mcp.length || 0}</strong><span>MCP servers</span></article><article><strong>${state.projects.length}</strong><span>projects</span></article></div>
    <div class="two"><div class="l"><h2>Model and settings</h2><p>Values declared in this file. Other Codex layers can override them.</p></div><div><div class="row"><span>Model</span><strong class="mono">${esc(s?.scalars.find(x => x.key === 'model')?.value || 'Default')}</strong></div><div class="row"><span>Reasoning effort</span><strong class="mono">${esc(s?.scalars.find(x => x.key === 'model_reasoning_effort')?.value || 'Default')}</strong></div><p class="source">${esc(configPath())}</p></div></div>
    <div class="two"><div class="l"><h2>Where values come from</h2><p>Codex uses global and project files. Select a project to inspect its own files.</p></div><div><p class="state-note">Global settings: ${esc(state.configPath)}. Project instructions appear from AGENTS.md. Project settings appear when a .codex/config.toml file exists.</p></div></div></div>`;
}
function settingRows() {
  const s = settings();
  if (!s) return '<p class="empty">This project has no .codex/config.toml. Global settings apply.</p>';
  return s.scalars.map(x => {
    const key = `setting:${project}:${x.key}`, value = staged(key, x.value);
    return `<div class="item"><div><h3>${esc(x.label)}</h3><p class="source">${esc(x.source)}</p></div><input type="text" data-setting="${esc(x.key)}" value="${esc(value)}" aria-label="${esc(x.label)}" placeholder="Default"></div>`;
  }).join('') + `<p class="state-note" style="margin-top:24px">Changes to security settings are applied only after you review and save them.</p>`;
}
function toggleRows(items, group, description) {
  if (!items?.length) return '<p class="empty">None found in this configuration file.</p>';
  return items.map(x => {
    const key = `toggle:${project}:${group}:${x.name}`, value = staged(key, x.enabled);
    return `<div class="item"><div><h3>${esc(x.name)}</h3><p>${esc(description)}${x.transport ? ' · ' + esc(x.transport) : ''}</p><p class="source">${esc(configPath())}</p></div><button class="sw" role="switch" aria-checked="${value}" aria-label="${esc(x.name)}" data-toggle="${esc(group)}" data-name="${esc(x.name)}"></button></div>`;
  }).join('');
}
function settingsPage() {
  const s = settings();
  return head('Model and settings', project ? 'Values in this project. Missing values are inherited from the global configuration.' : 'The global Codex configuration.') +
    `<div class="band"><div class="two"><div class="l"><h2>Defaults</h2><p>Model, reasoning and execution settings.</p></div><div class="list">${settingRows()}</div></div>
    <div class="two"><div class="l"><h2>Features</h2><p>Flags defined in the configuration file.</p></div><div class="list">${toggleRows(s?.features, 'features', 'Feature')}</div></div>
    <div class="two"><div class="l"><h2>All file values</h2><p>Every key in this file. Potential credentials are hidden. The editor above supports selected settings.</p></div><div class="list">${s?.all.length ? `<details><summary class="b">Show ${s.all.length} values</summary>${s.all.map(x => `<div class="row"><code>${esc(x.key)}</code><span class="source">${esc(x.value)}</span></div>`).join('')}</details>` : '<p class="empty">No project configuration file found.</p>'}</div></div></div>`;
}
function instructionsPage() {
  const list = docs();
  return head('Instructions', 'AGENTS.md files that Codex reads from this computer.') +
    `<div class="band"><div class="list">${list.length ? list.map(d => `<a class="sk" href="#instructions/${encodeURIComponent(d.path)}"><span class="ico" style="--i:#3d6fd1">✎</span><div><strong>${esc(d.path.split('/').pop())}</strong><p>${esc(d.path)}</p></div><span class="tag">${d.editable ? 'Editable' : 'Read only'}</span>→</a>`).join('') : '<p class="empty">No AGENTS.md file found at this scope.</p>'}</div></div>`;
}
function skillsPage() {
  const list = skills().filter(s => `${s.name} ${s.description} ${s.source}`.toLowerCase().includes(query.toLowerCase()));
  return head('Skills', 'Local Codex skills, shared skills and installed plugin skills.') +
    `<div class="band"><div class="bar"><p class="source">${skills().length} skills in this scope</p><button class="b p" id="open-library">Open shared skills library</button></div><div class="skill-list">${list.map(s => `<a class="skill-card" href="#skills/${encodeURIComponent(s.path)}"><small>${esc(s.source)}</small><strong>/${esc(s.name)}</strong><p>${esc(s.description || 'No description in frontmatter.')}</p></a>`).join('') || '<p class="empty">No matching skills.</p>'}</div></div>`;
}
function connectionsPage() {
  const s = settings();
  return head('Connections', 'MCP servers and plugins declared in the selected Codex configuration file.') +
    `<div class="band"><div class="two"><div class="l"><h2>MCP servers</h2><p>Switches write the server’s enabled value.</p></div><div class="list">${toggleRows(s?.mcp, 'mcp_servers', 'MCP server')}</div></div>
    <div class="two"><div class="l"><h2>Plugins</h2><p>Installed plugin switches from config.toml.</p></div><div class="list">${toggleRows(s?.plugins, 'plugins', 'Plugin')}</div></div></div>`;
}
function detail() {
  const [kind, encoded] = view().split('/');
  const path = decodeURIComponent(encoded || '');
  const d = (kind === 'skills' ? skills() : docs()).find(x => x.path === path);
  if (!d) return head('File not found', 'The selected file is no longer in this scope.');
  const key = `text:${path}`, value = staged(key, d.body);
  return head(kind === 'skills' ? d.name : 'Instructions', d.description || d.path) +
    `<div class="band docbox"><div class="bar"><span class="source">${esc(d.path)} · ${Math.round(d.bytes / 1024 * 10) / 10} kB</span>${d.editable ? `<button class="b" id="edit-file">${editor === path ? 'Preview' : 'Edit'}</button>` : ''}</div>
    ${d.editable ? '' : '<p class="note">This file may contain a secret or is too large. Open it in your editor.</p>'}
    ${editor === path && d.editable ? `<textarea id="file-body" aria-label="File contents" spellcheck="false">${esc(value)}</textarea>` : `<pre>${esc(value)}</pre>`}</div>`;
}
function draw() {
  if (!state) return;
  sidebar();
  const v = view();
  $('#main').innerHTML = v.includes('/') ? detail() : ({ overview, settings: settingsPage, instructions: instructionsPage, skills: skillsPage, connections: connectionsPage }[v] || overview)();
  $('#search').style.visibility = v === 'skills' || v.startsWith('skills/') ? 'visible' : 'hidden';
  $('#open-library')?.addEventListener('click', () => window.myAI.switchProvider('skills'));
  $('#edit-file')?.addEventListener('click', () => { editor = editor === decodeURIComponent(v.split('/')[1]) ? null : decodeURIComponent(v.split('/')[1]); draw(); });
  $('#file-body')?.addEventListener('input', event => {
    const d = [...docs(), ...skills()].find(x => x.path === editor);
    if (d) stage(`text:${d.path}`, event.target.value, d.body, `Edit ${d.path}`, d.path,
      { type: 'text', path: d.path, base: d.sha, body: event.target.value });
  });
  document.querySelectorAll('[data-setting]').forEach(input => input.addEventListener('change', () => {
    const key = input.dataset.setting, base = settings().scalars.find(x => x.key === key);
    stage(`setting:${project}:${key}`, input.value, base.value, `${base.label}: ${input.value || 'Default'}`, configPath(),
      { type: 'setting', project, key, value: input.value, base: configSha() });
  }));
  document.querySelectorAll('[data-toggle]').forEach(button => button.addEventListener('click', () => {
    const group = button.dataset.toggle, name = button.dataset.name;
    const list = group === 'features' ? settings().features : group === 'plugins' ? settings().plugins : settings().mcp;
    const base = list.find(x => x.name === name), key = `toggle:${project}:${group}:${name}`;
    const value = !staged(key, base.enabled);
    stage(key, value, base.enabled, `${name}: ${value ? 'on' : 'off'}`, configPath(),
      { type: 'toggle', project, group, name, enabled: value, base: configSha() });
    button.setAttribute('aria-checked', String(value));
  }));
  updateReview();
}
function review() {
  if (!pending.size) return;
  const rows = [...pending.values()].map(item => `<div class="review-item"><strong>${esc(item.label)}</strong><code>${esc(item.file)}</code><div class="before">Before: ${esc(String(item.before).slice(0, 1000))}</div><div class="after">After: ${esc(String(item.value).slice(0, 1000))}</div></div>`).join('');
  const dialog = $('#dlg');
  dialog.innerHTML = `<div class="h"><h2 id="dlg-title">Review before you save</h2><button class="b i" id="close-dialog" aria-label="Close">×</button></div><div class="in review-list">${rows}</div><div class="f"><span class="source">A backup is created before saving.</span><button class="b p" id="save">Save ${pending.size} changes</button></div>`;
  $('#close-dialog').onclick = () => dialog.close();
  $('#save').onclick = save;
  dialog.showModal();
}
async function save() {
  if (busy) return;
  busy = true; updateReview();
  try {
    const before = [...pending.values()];
    const result = await window.myAI.codex('save', { ops: before.map(x => x.op), labels: before.map(x => x.label) });
    state = result.state; pending.clear(); editor = null;
    $('#dlg').close(); draw();
    show('Saved to disk and verified.');
  } catch (e) { show(e.message); $('#save').disabled = false; }
  finally { busy = false; updateReview(); }
}
async function undo(id) {
  try { const result = await window.myAI.codex('undo', { id }); state = result.state; pending.clear(); draw(); show('The save was undone.'); }
  catch (e) { show(e.message); }
}
async function load() {
  try {
    const selected = await window.myAI.getProject();
    state = await window.myAI.codex('read');
    project = state.projects.some(p => p.path === selected.absolute) ? selected.absolute : '';
    $('#project').innerHTML = '<option value="">All projects</option>' + state.projects.map(p => `<option value="${esc(p.path)}">${esc(p.name)}</option>`).join('');
    $('#project').value = project;
    draw();
  } catch (e) { $('#main').innerHTML = head('Could not read Codex configuration', e.message); }
}
$('#provider').onchange = e => window.myAI.switchProvider(e.target.value);
$('#project').onchange = async e => {
  try {
    await window.myAI.selectProject(e.target.value);
    project = e.target.value; pending.clear(); editor = null; location.hash = 'overview'; draw();
  } catch (error) { show(error.message); $('#project').value = project; }
};
$('#search').oninput = e => { query = e.target.value; if (view() !== 'skills') location.hash = 'skills'; else draw(); };
$('#theme').onclick = () => { const dark = document.documentElement.dataset.theme === 'dark'; document.documentElement.dataset.theme = dark ? 'light' : 'dark'; localStorage.setItem('my-ai-theme', document.documentElement.dataset.theme); };
$('#review').onclick = review;
window.addEventListener('hashchange', () => { editor = null; draw(); });
window.addEventListener('focus', async () => { if (!pending.size && !editor && state) { const next = await window.myAI.codex('read').catch(() => null); if (next && JSON.stringify(next) !== JSON.stringify(state)) { state = next; draw(); } } });
document.documentElement.dataset.theme = localStorage.getItem('my-ai-theme') || 'dark';
load();
})();
