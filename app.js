import { get, set, flag, DEFAULTS, addRecent, markSeen, seenCount } from './store.js';
import { search } from './search.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let D = { topics: [], debates: [], eras: [] };

/* ---------- theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = flag('theme');
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && mq.matches);
  const b = $('#themeToggle');
  b.textContent = dark ? 'Light mode' : 'Dark mode';
  b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
$('#themeToggle').onclick = () => {
  const dark = document.documentElement.dataset.theme === 'dark' || (flag('theme') === 'system' && mq.matches);
  set('theme', dark ? 'light' : 'dark'); applyTheme();
};
mq.addEventListener('change', applyTheme);

/* ---------- helpers ---------- */
const topic = id => D.topics.find(t => t.id === id);
const debate = id => D.debates.find(d => d.id === id);
const statusTag = d => d.status === 'current'
  ? `<span class="tag current">Current, ${esc(d.date)}</span>` : `<span class="tag book">Book</span>`;
const srcLine = s => {
  if (!s || !s.author || !s.title || !s.year) return '<span class="src-open">[Source open]</span>';
  const pg = s.pages ? `, ${esc(s.pages)}` : '';
  const url = s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">link</a>` : '';
  const ret = s.retrieved ? ` (retrieved ${esc(s.retrieved)})` : '';
  return `${esc(s.author)}, <em>${esc(s.title)}</em>, ${esc(s.year)}${pg}${url}${ret}`;
};
const srcList = (list, cls = 'list') => !list || !list.length
  ? '<p class="src-open">[Source open]</p>'
  : `<ul class="${cls}">${list.map(s => `<li class="source-line">${srcLine(s)}</li>`).join('')}</ul>`;

// Wrap glossary terms in tappable buttons; escape first so only our markup is HTML.
function withTerms(text, glossary) {
  const html = esc(text);
  if (!glossary.length) return html;
  const terms = [...glossary].sort((a, b) => b.term.length - a.term.length);
  const re = new RegExp(`(?<![\\w])(${terms.map(g => esc(g.term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w])`, 'gi');
  return html.replace(re, m => `<button type="button" class="term" data-action="term" data-term="${m.toLowerCase()}">${m}</button>`);
}

function openSheet(title, html) {
  $('#sheetTitle').textContent = title; $('#sheetContent').innerHTML = html; $('#sheet').hidden = false;
  $('#sheet .btn').focus();
}
const closeSheet = () => { $('#sheet').hidden = true; };

/* ---------- read aloud ---------- */
let speaking = false;
function stopSpeech() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  speaking = false;
}
function toggleSpeech(text) {
  const st = $('#ttsStatus'), btn = $('#ttsBtn');
  if (!('speechSynthesis' in window)) { st.textContent = 'Read aloud is not supported in this browser.'; return; }
  if (speaking) { stopSpeech(); st.textContent = 'Stopped.'; btn.textContent = 'Read aloud'; return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.onend = () => { speaking = false; st.textContent = 'Finished.'; btn.textContent = 'Read aloud'; };
  u.onerror = () => { speaking = false; st.textContent = 'Stopped.'; btn.textContent = 'Read aloud'; };
  speaking = true; st.textContent = 'Reading aloud…'; btn.textContent = 'Stop';
  speechSynthesis.speak(u);
}

/* ---------- views ---------- */
function searchResults(q) {
  const r = search(q, D);
  const n = Object.values(r).reduce((a, l) => a + l.length, 0);
  if (!q.trim()) return '';
  if (!n) return `<p class="muted">No results for “${esc(q)}”.</p>`;
  return Object.entries(r).filter(([, l]) => l.length).map(([g, l]) =>
    `<div class="group-title">${g} (${l.length})</div>` + l.map(x =>
      `<a class="card" href="${x.href}"><h3>${esc(x.title)}</h3><div class="muted">${esc(x.text)}${x.meta ? ' · ' + esc(x.meta) : ''}</div></a>`).join('')).join('');
}

function topicCard(t) {
  const show = flag('show_progress'), n = seenCount(t), total = t.sections.length;
  const bar = show ? `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}" aria-label="Progress"><span style="width:${n / total * 100}%"></span></div><div class="muted">${n} of ${total} sections opened</div>` : '';
  return `<a class="card" href="#/t/${t.id}"><h3>${esc(t.title)}</h3><div class="muted">${esc(t.era.label)} · ${total} sections</div>${bar}</a>`;
}

function renderHome(withContent = true, focusSearch = false) {
  const recent = get('recent', []).filter(r => topic(r.topicId)?.sections.some(s => s.id === r.sectionId));
  view.innerHTML = `
    <input class="search" id="q" type="search" placeholder="Search topics, terms, debates…" aria-label="Search" autocomplete="off" enterkeyhint="search">
    <div id="results"></div>
    <div id="homeContent" ${withContent ? '' : 'hidden'}>
      ${recent.length ? `<h2>Recently viewed</h2>${recent.map(r => { const t = topic(r.topicId), s = t.sections.find(x => x.id === r.sectionId);
        return `<a class="card" href="#/s/${t.id}/${s.id}"><h3>${esc(s.title)}</h3><div class="muted">${esc(t.title)}</div></a>`; }).join('')}` : ''}
      <h2>Topics</h2>${D.topics.map(topicCard).join('')}
    </div>`;
  const q = $('#q');
  q.oninput = () => { $('#results').innerHTML = searchResults(q.value); $('#homeContent').hidden = withContent ? !!q.value.trim() : true; };
  if (focusSearch) q.focus();
}

function renderTopic(id) {
  const t = topic(id); if (!t) return notFound();
  const seen = get('seen', []);
  view.innerHTML = `<h1>${esc(t.title)}</h1><p class="muted">${esc(t.era.label)}</p>
    ${t.sections.map((s, i) => `<a class="card" href="#/s/${t.id}/${s.id}"><h3>${i + 1}. ${esc(s.title)}${seen.includes(t.id + '/' + s.id) ? ' <span class="muted">(opened)</span>' : ''}</h3><div class="muted">${esc(s.keyStatement)}</div></a>`).join('')}
    ${t.debateIds?.length ? `<h2>Debates</h2>${t.debateIds.map(debate).filter(Boolean).map(d => `<a class="card" href="#/debate/${d.id}"><h3>${esc(d.title)}</h3>${statusTag(d)}</a>`).join('')}` : ''}`;
}

function renderSection(tid, sid) {
  const t = topic(tid), i = t?.sections.findIndex(s => s.id === sid);
  if (!t || i < 0) return notFound();
  const s = t.sections[i];
  addRecent(tid, sid); markSeen(tid, sid);
  const d = t.debateIds?.map(debate).find(Boolean);
  const prev = t.sections[i - 1], next = t.sections[i + 1];
  view.innerHTML = `<article id="card" data-tid="${tid}" data-sid="${sid}">
    <p class="muted"><a href="#/t/${t.id}">${esc(t.title)}</a> · Section ${i + 1} of ${t.sections.length}</p>
    <h1>${i + 1}. ${esc(s.title)}</h1>
    <div class="key">${esc(s.keyStatement)}</div>
    ${s.body.map(p => `<p>${withTerms(p, s.glossary || [])}</p>`).join('')}
    <div class="source-line"><strong>Source:</strong> ${s.sources?.length ? srcLine(s.sources[0]) + (s.sources.length > 1 ? ` <span class="muted">(+${s.sources.length - 1} more)</span>` : '') : '<span class="src-open">[Source open]</span>'}</div>
    <div class="actions">
      ${d ? `<a class="btn primary" href="#/debate/${d.id}">Open related debate</a>` : '<button class="btn primary" disabled>No related debate yet</button>'}
      <div class="row">
        <button class="btn" id="ttsBtn" data-action="tts" type="button">Read aloud</button>
        <button class="btn" data-action="book" type="button">Source in book</button>
        <button class="btn" data-action="timeline" type="button">Show on timeline</button>
      </div>
      <div class="status muted" id="ttsStatus" role="status" aria-live="polite"></div>
    </div>
    <div class="pager">
      ${prev ? `<a class="btn ghost" href="#/s/${tid}/${prev.id}">← Previous</a>` : '<span></span>'}
      ${next ? `<a class="btn ghost" href="#/s/${tid}/${next.id}">Next →</a>` : '<span></span>'}
    </div></article>`;
  // Swipe between sections.
  let x0 = null;
  const card = $('#card');
  card.ontouchstart = e => { x0 = e.touches[0].clientX; };
  card.ontouchend = e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    const to = dx < -70 ? next : dx > 70 ? prev : null;
    if (to) location.hash = `#/s/${tid}/${to.id}`;
  };
}

function debateCard(d, { link = true } = {}) {
  const ts = (d.topicIds || []).map(topic).filter(Boolean);
  return `<div class="card"><h3>${link ? `<a href="#/debate/${d.id}">${esc(d.title)}</a>` : esc(d.title)}</h3>${statusTag(d)}
    <p>${esc(d.summary)}</p><div class="group-title">Sources</div>${srcList(d.sources)}
    ${ts.length ? `<div class="group-title">Linked topics</div>${ts.map(t => `<a href="#/t/${t.id}">${esc(t.title)}</a>`).join(' · ')}` : ''}</div>`;
}
const renderDebate = id => { const d = debate(id); view.innerHTML = d ? `<h1>Debate</h1>${debateCard(d, { link: false })}` : ''; if (!d) notFound(); };
const renderDebates = () => { view.innerHTML = `<h1>Debates</h1>${D.debates.map(d => debateCard(d)).join('')}`; };

/* Timeline: both layouts render; CSS media query (orientation) shows one. */
const hue = i => (i * 67 + 150) % 360;
function renderTimeline(focusTopic) {
  const A = flag('debate_display') === 'dropdown';
  const inEra = (e, d) => d.era.start >= e.start && d.era.start < e.end;
  const topicsIn = e => D.topics.filter(t => t.era.start >= e.start && t.era.start < e.end);
  const debateLine = d => A
    ? `<button class="btn ghost" data-action="pick-debate" data-id="${d.id}" type="button">${esc(d.title)}</button>`
    : `<a class="btn ghost" href="#/debate/${d.id}">${esc(d.title)}</a>`;
  const portrait = D.eras.map((e, i) => {
    const ds = D.debates.filter(d => inEra(e, d)), ts = topicsIn(e);
    return `<details class="era" style="--h:${hue(i)}" ${focusTopic && ts.some(t => t.id === focusTopic) ? 'open' : ''} id="era-${e.id}">
      <summary>${esc(e.label)}<span class="years">${e.start}–${e.end}</span></summary>
      ${ts.map(t => `<p><strong>Topic:</strong> <a href="#/t/${t.id}">${esc(t.title)}</a></p>`).join('')}
      <details><summary class="btn ghost">Debates (${ds.length})</summary>${ds.length ? ds.map(debateLine).join('<br>') : '<p class="muted">None in this era.</p>'}</details>
    </details>`;
  }).join('');
  const min = D.eras[0].start, max = D.eras.at(-1).end, PX = 4, W = (max - min) * PX, x = y => (y - min) * PX;
  const yrs = []; for (let y = Math.ceil(min / 50) * 50; y <= max; y += 50) yrs.push(y);
  const landscape = `<div class="band-wrap"><div class="band" style="width:${W}px">
    ${yrs.map(y => `<div class="yr" style="left:${x(y)}px">${y}</div>`).join('')}
    ${D.eras.map((e, i) => `<button class="era-a" style="--h:${hue(i)};left:${x(e.start)}px;width:${(e.end - e.start) * PX}px" data-action="era-card" data-id="${e.id}" type="button">${esc(e.label)}<br><span class="years" style="margin:0">${e.start}–${e.end}</span></button>`).join('')}
    ${D.debates.map(d => `<button class="mk" style="left:${x(d.era.start)}px" data-action="${A ? 'pick-debate' : 'open-debate'}" data-id="${d.id}" type="button" aria-label="Debate: ${esc(d.title)}">${d.era.start}</button>`).join('')}
  </div></div><div id="tlCard"></div>`;
  const dropdown = A ? `<label class="muted" for="dbSel">Debates</label>
    <select id="dbSel" data-action="debate-select"><option value="">Choose a debate…</option>${D.debates.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}</select><div id="dbCard"></div>` : '';
  view.innerHTML = `<h1>Timeline</h1>${dropdown}<div class="tl-port">${portrait}</div><div class="tl-land">${landscape}</div>`;
  if (focusTopic) $(`details.era[open]`)?.scrollIntoView();
}

function renderSettings() {
  const radio = (name, label, opts) => `<fieldset><legend>${label}</legend>${opts.map(([v, l]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${v}" ${String(flag(name)) === String(v) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>`;
  view.innerHTML = `<h1>Settings</h1>
    ${radio('theme', 'Theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']])}
    <fieldset><legend>Progress</legend><label class="opt"><input type="checkbox" id="prog" ${flag('show_progress') ? 'checked' : ''}> Show progress bar per topic</label></fieldset>
    ${radio('debate_display', 'Debate display on timeline', [['dropdown', 'A: dropdown at top'], ['page', 'B: own page']])}
    ${radio('timeline_button', '“Show on timeline” button', [['jump', 'Jump to the era on the timeline'], ['sheet', 'Show era info in a sheet']])}
    <p class="muted">Settings are stored on this device only.</p>`;
}

const notFound = () => { view.innerHTML = '<h1>Not found</h1><p><a href="#/">Back to start</a></p>'; };

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action, id = el.dataset.id;
  const sec = () => { const c = $('#card'); const t = topic(c.dataset.tid); return { t, s: t.sections.find(x => x.id === c.dataset.sid) }; };
  if (a === 'close-sheet') closeSheet();
  else if (a === 'term') {
    const { s } = sec(), g = s.glossary.find(x => x.term.toLowerCase() === el.dataset.term);
    openSheet(g.term, `<p>${esc(g.definition)}</p>`);
  } else if (a === 'tts') {
    const { s } = sec(); toggleSpeech([s.title, s.keyStatement, ...s.body].join('. '));
  } else if (a === 'book') {
    const { s } = sec(); openSheet('Source', srcList(s.sources));
  } else if (a === 'timeline') {
    const { t } = sec();
    if (flag('timeline_button') === 'sheet') openSheet('On the timeline', `<p><strong>${esc(t.title)}</strong>: ${esc(t.era.label)}</p><p class="muted">Eras: ${D.eras.filter(er => t.era.start < er.end && t.era.end > er.start).map(er => esc(er.label)).join(', ')}</p>`);
    else { sessionStorage.setItem('csref:focus', t.id); location.hash = '#/timeline'; }
  } else if (a === 'pick-debate') {
    const sel = $('#dbSel'); if (sel) { sel.value = id; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.scrollIntoView(); }
    else { $('#tlCard').innerHTML = debateCard(debate(id)); }
  } else if (a === 'open-debate') location.hash = `#/debate/${id}`;
  else if (a === 'era-card') {
    const er = D.eras.find(x => x.id === id);
    $('#tlCard').innerHTML = `<div class="card"><h3>${esc(er.label)}</h3><p class="muted">${er.start}–${er.end}</p>${D.topics.filter(t => t.era.start >= er.start && t.era.start < er.end).map(t => `<a href="#/t/${t.id}">${esc(t.title)}</a>`).join(' · ')}</div>`;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'theme' || t.name === 'debate_display' || t.name === 'timeline_button') { set(t.name, t.value); if (t.name === 'theme') applyTheme(); }
  else if (t.id === 'prog') set('show_progress', t.checked);
  else if (t.id === 'dbSel') { const d = debate(t.value); $('#dbCard').innerHTML = d ? debateCard(d) : ''; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* ---------- router ---------- */
function route() {
  stopSpeech(); closeSheet();
  const [, p, a, b] = (location.hash || '#/').split('/');
  const tab = { '': 'home', t: 'home', s: 'home', search: 'search', timeline: 'timeline', debates: 'debates', debate: 'debates', settings: 'settings' }[p ?? ''] ?? 'home';
  document.querySelectorAll('.tabs a').forEach(l => l.toggleAttribute('aria-current', l.dataset.tab === tab) || l.removeAttribute('aria-current'));
  document.querySelectorAll('.tabs a').forEach(l => { if (l.dataset.tab === tab) l.setAttribute('aria-current', 'page'); });
  if (p === 's') renderSection(a, b);
  else if (p === 't') renderTopic(a);
  else if (p === 'search') renderHome(false, true);
  else if (p === 'timeline') { renderTimeline(sessionStorage.getItem('csref:focus')); sessionStorage.removeItem('csref:focus'); }
  else if (p === 'debates') renderDebates();
  else if (p === 'debate') renderDebate(a);
  else if (p === 'settings') renderSettings();
  else renderHome();
  if (p !== 'search' && p) scrollTo(0, 0);
}

async function init() {
  applyTheme();
  try {
    const [topics, debates, eras] = await Promise.all(['topics', 'debates', 'eras'].map(n => fetch(`content/${n}.json`).then(r => r.json())));
    D = { topics, debates, eras };
  } catch { view.innerHTML = '<h1>Content could not be loaded</h1><p>Open the app once while online.</p>'; return; }
  addEventListener('hashchange', route); route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
