const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
let data = { items: [] }, selected = '', detail = null, filter = 'all', category = '', query = '', busy = false;
const labels = { all: 'All skills', both: 'Both agents', claude: 'Claude', codex: 'Codex', unused: 'Not enabled' };
const icon = provider => `<img src="../../assets/${provider}.svg" alt="">`;
function notice(message, error = false) { $('#notice').textContent = message; $('#notice').className = 'notice' + (error ? ' error' : ''); $('#notice').hidden = !message; }
function providers(item) { return `<span class="badge-row"><span class="provider ${item.providers.claude ? 'on' : ''}">${icon('claude')} Claude</span><span class="provider ${item.providers.codex ? 'on' : ''}">${icon('codex')} Codex</span></span>`; }
function matches(item) {
  if (filter === 'both' && !(item.providers.claude && item.providers.codex)) return false;
  if (filter === 'claude' && !item.providers.claude) return false;
  if (filter === 'codex' && !item.providers.codex) return false;
  if (filter === 'unused' && (item.providers.claude || item.providers.codex)) return false;
  if (category && item.category !== category) return false;
  return `${item.name} ${item.description} ${item.category} ${item.source}`.toLowerCase().includes(query.toLowerCase());
}
function drawNav() {
  $('#filters').innerHTML = Object.entries(labels).map(([key, label]) => `<button data-filter="${key}" ${filter === key ? 'aria-current="page"' : ''}><span>${esc(label)}</span><span class="filter-count">${data.items.filter(item => key === 'all' || key === 'both' && item.providers.claude && item.providers.codex || key === 'unused' && !item.providers.claude && !item.providers.codex || item.providers[key]).length}</span></button>`).join('');
  const categories = [...new Set(data.items.map(item => item.category))].sort((a, b) => a.localeCompare(b));
  $('#categories').innerHTML = `<button data-category="" ${!category ? 'aria-current="page"' : ''}><span>All categories</span><span class="filter-count">${data.items.length}</span></button>` + categories.map(value => `<button data-category="${esc(value)}" ${category === value ? 'aria-current="page"' : ''}><span>${esc(value)}</span><span class="filter-count">${data.items.filter(item => item.category === value).length}</span></button>`).join('');
}
function drawList() {
  const items = data.items.filter(matches);
  $('#count').textContent = `${items.length} of ${data.items.length} local skills`;
  $('#results').innerHTML = items.map(item => `<button class="library-card" data-open="${item.id}" aria-pressed="${selected === item.id}"><div class="card-top"><h3>/${esc(item.name)}</h3><span class="category-tag">${esc(item.category)}</span></div><p>${esc(item.description || 'No description in SKILL.md')}</p><div class="card-bottom">${providers(item)}<span class="source" title="${esc(item.source)}">${esc(item.source)}</span></div></button>`).join('') || '<p class="empty-library">No skills match this search and filter.</p>';
}
function drawDetail() {
  const el = $('#detail');
  if (!detail) { el.hidden = true; return; }
  el.hidden = false;
  const path = detail.source;
  el.innerHTML = `<div class="detail-top"><div><div class="eyebrow">SKILL DETAILS</div><h2>/${esc(detail.name)}</h2><p>${esc(detail.description || 'No description in SKILL.md')}</p><div class="mono-path">${esc(path)}</div></div><button class="b" data-close>Close</button></div>
  <div class="detail-section"><h3>Category</h3><p>Organizes this skill in My AI. It does not change the provider's SKILL.md format.</p><div class="category-edit"><input id="category-input" type="text" maxlength="40" value="${esc(detail.category)}" aria-label="Category"><button class="b" data-category-save>Save category</button></div></div>
  <div class="detail-section"><h3>Availability</h3><p>${detail.managed ? 'My AI links this one local skill folder into each selected agent’s personal skills directory.' : detail.adoptable ? 'This personal skill is owned by an agent directory. Move it into the My AI library to control availability.' : 'This skill comes from a link or legacy location. Link its source collection to manage it in place.'}</p>${detail.managed ? ['claude', 'codex'].map(provider => `<div class="provider-switch"><div class="label">${icon(provider)}<div><strong>${provider === 'claude' ? 'Claude' : 'Codex'}</strong><small>${esc(data.roots[provider])}</small></div></div><button class="sw" role="switch" aria-label="Enable for ${provider}" aria-checked="${detail.providers[provider]}" data-toggle="${provider}"></button></div>`).join('') : `${providers(detail)}${detail.adoptable ? '<div><button class="b p" data-adopt>Manage this skill</button></div>' : ''}`}</div>
  <div class="detail-section"><h3>SKILL.md</h3><p>${detail.editable ? 'Edit the shared source. Both enabled agents read this file.' : detail.private ? 'This file may contain a credential and is hidden in the app.' : detail.managed ? 'This file is too large to edit here.' : 'Bring this skill into the library to edit its shared source.'}</p>${detail.editable ? `<textarea id="skill-body" spellcheck="false" aria-label="Skill content">${esc(detail.body)}</textarea><button class="b p" data-text-save>Review and save</button>` : ''}</div>`;
}
function draw() { drawNav(); drawList(); drawDetail(); }
async function refresh(preferredName) {
  data = await window.myAI.library('read');
  if (preferredName) selected = data.items.find(item => item.managed && item.name === preferredName)?.id || '';
  if (selected) detail = await window.myAI.library('detail', { id: selected }).catch(() => null);
  if (!detail) selected = '';
  draw();
}
async function action(work, message, preferredName) {
  if (busy) return;
  busy = true;
  try { await work(); await refresh(preferredName); notice(message); }
  catch (error) { notice(error.message || String(error), true); }
  finally { busy = false; }
}
function modal(title, content, confirmLabel, work) {
  const el = $('#modal');
  el.innerHTML = `<div class="h"><h2 id="modal-title">${esc(title)}</h2><button class="b i" data-cancel aria-label="Close">×</button></div><div class="in">${content}</div><div class="f"><button class="b" data-cancel>Cancel</button><button class="b p" data-confirm>${esc(confirmLabel)}</button></div>`;
  el.showModal();
  el.querySelectorAll('[data-cancel]').forEach(button => button.onclick = () => el.close());
  el.querySelector('[data-confirm]').onclick = () => { el.close(); work(); };
}
$('#filters').onclick = event => { const button = event.target.closest('[data-filter]'); if (button) { filter = button.dataset.filter; draw(); } };
$('#categories').onclick = event => { const button = event.target.closest('[data-category]'); if (button) { category = button.dataset.category; draw(); } };
$('#search').oninput = event => { query = event.target.value; drawList(); };
$('#results').onclick = async event => {
  const button = event.target.closest('[data-open]');
  if (!button) return;
  selected = button.dataset.open;
  try { detail = await window.myAI.library('detail', { id: selected }); draw(); $('#detail').scrollIntoView({ behavior: 'smooth' }); }
  catch (error) { notice(error.message, true); }
};
$('#detail').onclick = event => {
  const button = event.target.closest('button');
  if (!button || !detail) return;
  if (button.hasAttribute('data-close')) { selected = ''; detail = null; draw(); return; }
  if (button.hasAttribute('data-category-save')) {
    const value = $('#category-input').value;
    action(() => window.myAI.library('category', { id: selected, category: value }), 'Category saved.');
  }
  if (button.hasAttribute('data-adopt')) {
    const name = detail.name;
    modal('Manage this skill', `<p class="modal-copy">Move <strong>/${esc(name)}</strong> into the local My AI library and leave a link in its current agent directory. Its content stays on this computer.</p><p class="mono-path">${esc(detail.source)}</p>`, 'Move into library', () => action(() => window.myAI.library('adopt', { id: selected }), 'Skill is now managed by My AI.', name));
  }
  if (button.hasAttribute('data-toggle')) {
    const provider = button.dataset.toggle, enabled = !detail.providers[provider], name = detail.name;
    modal(`${enabled ? 'Enable' : 'Disable'} for ${provider === 'claude' ? 'Claude' : 'Codex'}`, `<p class="modal-copy">${enabled ? 'Add' : 'Remove'} the local skill link for <strong>/${esc(name)}</strong> in ${provider === 'claude' ? 'Claude' : 'Codex'}’s personal skills directory.</p><p class="mono-path">${esc(data.roots[provider])}/${esc(name)}</p>`, enabled ? 'Enable' : 'Disable', () => action(() => window.myAI.library('provider', { id: selected, provider, enabled }), `${provider === 'claude' ? 'Claude' : 'Codex'} ${enabled ? 'enabled' : 'disabled'} for /${name}.`));
  }
  if (button.hasAttribute('data-text-save')) {
    const body = $('#skill-body').value, id = selected;
    if (body === detail.body) { notice('No changes to save.'); return; }
    modal('Review skill edit', `<p class="modal-copy">Save changes to the shared <strong>SKILL.md</strong> for /${esc(detail.name)}? My AI checks for changes made outside the app and keeps a local backup.</p><p class="mono-path">${esc(detail.source)}/SKILL.md</p>`, 'Save skill', () => action(() => window.myAI.library('text', { id, body, baseSha: detail.sha }), 'Skill saved and verified.'));
  }
};
$('#create').onclick = () => {
  modal('New skill', `<p class="modal-copy">Create one local skill source. Choose Claude and Codex availability after creation.</p><label>Name<input id="new-name" type="text" placeholder="review-changes" maxlength="63"></label><label>Description<input id="new-desc" type="text" placeholder="When and how this skill should be used" maxlength="500"></label><label>Category<input id="new-category" type="text" placeholder="Uncategorized" maxlength="40"></label>`, 'Create skill', () => action(() => window.myAI.library('create', { name: $('#new-name').value.trim(), description: $('#new-desc').value.trim(), category: $('#new-category').value.trim() }), 'Skill created. Choose its agents next.', $('#new-name').value.trim()));
};
$('#import').onclick = () => action(async () => { const result = await window.myAI.chooseSkill(); if (!result) throw new Error('No folder selected.'); }, 'Skill collection linked in place. Select a skill to choose its agents.');
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => window.myAI.switchProvider(button.dataset.view));
$('#theme').onclick = () => { const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = next; localStorage.setItem('my-ai-theme', next); };
document.documentElement.dataset.theme = localStorage.getItem('my-ai-theme') || 'dark';
refresh().catch(error => notice(error.message || String(error), true));
