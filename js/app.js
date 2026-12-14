import { get, set, flag, addRecent, markSeen } from './store.js';
import { search } from './search.js';

// Keep in step with CACHE in sw.js ('csref-v' + VERSION); bump both with every release.
const VERSION = '10', RELEASED = '2026-12-14';
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let D = { topics: [], debates: [], eras: [], themes: [] };
// Filter state per list (kept while the app is open).
const F = { home: { era: 'all', theme: 'all', sort: 'default' }, deb: { q: '', type: 'all', era: 'all', theme: 'all', sort: 'default' } };

/* ---------- theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = flag('theme');
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
mq.addEventListener('change', applyTheme);

/* ---------- icons (inline SVG, no text) ---------- */
const ICONS = {
  speaker: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  book: '<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  debate: '<path d="M4 5h11v8H9l-3 3v-3H4z"/><path d="M18 9h2v8h-2v3l-3-3h-5"/>',
  timeline: '<path d="M3 12h18"/><circle cx="7" cy="12" r="2"/><circle cx="14" cy="12" r="2"/><path d="M7 6v4M14 14v4"/>',
};
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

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
  if (speaking) { stopSpeech(); st.textContent = 'Stopped.'; btn.setAttribute('aria-pressed', 'false'); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.onend = () => { speaking = false; st.textContent = 'Finished.'; btn.setAttribute('aria-pressed', 'false'); };
  u.onerror = () => { speaking = false; st.textContent = 'Stopped.'; btn.setAttribute('aria-pressed', 'false'); };
  speaking = true; st.textContent = 'Reading aloud…'; btn.setAttribute('aria-pressed', 'true');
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
  return `<a class="card" href="#/t/${t.id}"><h3>${esc(t.title)}</h3><div class="muted">${esc(t.era.label)} · ${t.sections.length} sections</div></a>`;
}

/* ---------- home list ---------- */
const topicItems = list => list.length ? list.map((t, i) => `<a class="item" href="#/t/${t.id}"><span class="num">${String(i + 1).padStart(2, '0')}</span><span><span class="tt">${esc(t.title)}</span><span class="muted">${esc(t.era.label)} · ${t.sections.length} sections</span></span></a>`).join('') : '<p class="muted">No topics match these filters.</p>';
const ERA_SHORT = { colonial: 'Colonial', republic: 'Republic', interwar: 'Interwar', coldwar: 'Cold War', contemporary: 'Contemporary', none: 'Methods' };
const eraChips = () => `<div class="chips" role="group" aria-label="Filter by era">${[['all', 'All'], ...D.eras.map(e => [e.id, ERA_SHORT[e.id] || e.label]), ['none', 'Methods']].map(([id, l]) =>
  `<button type="button" class="chip${F.home.era === id ? ' on' : ''}" data-action="era-chip" data-id="${id}" data-label="${esc(l)}" aria-pressed="${F.home.era === id}">${esc(l)}</button>`).join('')}</div>`;
function continueCard() {
  const r = get('recent', []).find(x => topic(x.topicId)?.sections.some(s => s.id === x.sectionId)); if (!r) return '';
  const t = topic(r.topicId), i = t.sections.findIndex(s => s.id === r.sectionId);
  return `<a class="cont" href="#/s/${t.id}/${r.sectionId}"><small>Continue reading</small><span class="ct">${esc(t.title)}</span><span class="cs">${i + 1}. ${esc(t.sections[i].title)}</span></a>`;
}

/* ---------- filters ---------- */
const eraOf = y => D.eras.find(e => y >= e.start && y < e.end)?.id ?? 'none';
const topicEra = t => /^No fixed era/i.test(t.era.label) ? 'none' : eraOf(t.era.start);
const themesOfDebate = d => [...new Set((d.topicIds || []).flatMap(id => topic(id)?.themes || []))];
const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
const sel = (kind, key, label, opts, cur) => `<label>${label}<select data-filter="${key}" data-kind="${kind}">${opts.map(([v, l]) => opt(v, l, cur)).join('')}</select></label>`;
const SORTS = [['default', 'Default order'], ['asc', 'Earliest first'], ['desc', 'Latest first']];
const eraOpts = none => [['all', 'All eras'], ...D.eras.map(e => [e.id, `${e.label} (${e.start}–${e.end})`]), ...(none ? [['none', 'No fixed era (method topics)']] : [])];
const themeOpts = () => [['all', 'All themes'], ...D.themes.map(t => [t.id, t.label])];
const activeCount = f => Object.entries(f).filter(([k, v]) => v !== (k === 'q' ? '' : k === 'sort' ? 'default' : 'all')).length;
function filterPanel(kind) {
  const f = F[kind], n = activeCount(f);
  return `<details class="filters" ${n ? 'open' : ''}><summary>Filter and sort<span class="muted" id="fcount-${kind}">${n ? ` · ${n} active` : ''}</span></summary>
    ${kind === 'deb' ? `<label>Search debates<input type="search" class="search" data-filter="q" data-kind="deb" value="${esc(f.q)}" placeholder="Words in title or summary" autocomplete="off"></label>
      ${sel('deb', 'type', 'Type', [['all', 'All types'], ['book', 'Book debates'], ['current', 'Current debates']], f.type)}` : ''}
    ${kind === 'deb' ? sel(kind, 'era', 'Era', eraOpts(false), f.era) : ''}
    ${sel(kind, 'theme', 'Theme', themeOpts(), f.theme)}
    ${sel(kind, 'sort', 'Chronological order', SORTS, f.sort)}
    <button class="btn ghost" type="button" data-action="reset-filters" data-kind="${kind}">Reset</button></details>`;
}
const sortBy = (list, mode, start) => mode === 'default' ? list : [...list].sort((a, b) => mode === 'asc' ? start(a) - start(b) : start(b) - start(a));
function filteredTopics() {
  const f = F.home;
  return sortBy(D.topics.filter(t => (f.era === 'all' || topicEra(t) === f.era) && (f.theme === 'all' || (t.themes || []).includes(f.theme))), f.sort, t => t.era.start);
}
function filteredDebates() {
  const f = F.deb, q = f.q.trim().toLowerCase();
  return sortBy(D.debates.filter(d => (f.type === 'all' || d.status === f.type) && (f.era === 'all' || eraOf(d.era.start) === f.era)
    && (f.theme === 'all' || themesOfDebate(d).includes(f.theme)) && (!q || (d.title + ' ' + d.summary).toLowerCase().includes(q))), f.sort, d => d.era.start);
}
function refreshList(kind) {
  const list = kind === 'home' ? filteredTopics() : filteredDebates();
  const n = activeCount(F[kind]);
  $('#fcount-' + kind).textContent = n ? ` · ${n} active` : '';
  if (kind === 'home') {
    $('#topicHead').textContent = `Topics (${list.length})`; $('#topicList').innerHTML = topicItems(list);
    document.querySelectorAll('.chip[data-id]').forEach(c => { c.classList.toggle('on', c.dataset.id === F.home.era); c.setAttribute('aria-pressed', c.dataset.id === F.home.era); });
  }
  else { $('#debHead').textContent = `Debates (${list.length})`; $('#debateList').innerHTML = list.map(d => debateCard(d)).join('') || '<p class="muted">No debates match these filters.</p>'; }
}

function renderHome(withContent = true, focusSearch = false) {
  view.innerHTML = `
    <h1 class="serif home-title">Cultural &amp; American Studies</h1><p class="serif sub">A personal reference · ${D.topics.length} topics · ${D.debates.length} debates</p>
    <div class="searchrow"><input class="search" id="q" type="search" placeholder="Search topics, terms, debates…" aria-label="Search" autocomplete="off" enterkeyhint="search">
      <a class="btn ghost icon" href="#/index" aria-label="Index of key terms" title="Index of key terms">${icon('list')}</a></div>
    <div id="results"></div>
    <div id="homeContent" ${withContent ? '' : 'hidden'}>
      ${continueCard()}${eraChips()}${filterPanel('home')}
      <h2 id="topicHead" class="serif">Topics (${filteredTopics().length})</h2><div id="topicList" class="items">${topicItems(filteredTopics())}</div>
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
  view.innerHTML = `<article id="card" class="with-bar" data-tid="${tid}" data-sid="${sid}">
    <p class="muted"><a href="#/t/${t.id}">${esc(t.title)}</a> · Section ${i + 1} of ${t.sections.length}</p>
    <h1>${i + 1}. ${esc(s.title)}</h1>
    <div class="key">${esc(s.keyStatement)}</div>
    ${s.body.map(p => `<p>${withTerms(p, s.glossary || [])}</p>`).join('')}
    <div class="status muted" id="ttsStatus" role="status" aria-live="polite"></div>
    <div class="actionbar">
      ${d ? `<a class="act wide" href="#/debate/${d.id}">${icon('debate')}<span>Related debate</span></a>` : `<span class="act wide" aria-disabled="true">${icon('debate')}<span>No related debate</span></span>`}
      <button class="act" id="ttsBtn" data-action="tts" type="button" aria-label="Read aloud" title="Read aloud" aria-pressed="false">${icon('speaker')}</button>
      <button class="act" data-action="book" type="button" aria-label="Source in book" title="Source in book">${icon('book')}</button>
      <button class="act" data-action="timeline" type="button" aria-label="Show on timeline" title="Show on timeline">${icon('timeline')}</button>
    </div></article>`;
  const nx = $('#next'); nx.hidden = !next; nx.onclick = () => { if (next) location.hash = `#/s/${tid}/${next.id}`; };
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
const renderDebates = () => { const l = filteredDebates(); view.innerHTML = `<h1>Debates</h1>${filterPanel('deb')}<h2 id="debHead">Debates (${l.length})</h2><div id="debateList">${l.map(d => debateCard(d)).join('') || '<p class="muted">No debates match these filters.</p>'}</div>`; };

/* Timeline: both layouts render; CSS media query (orientation) shows one. */
const hue = i => (i * 67 + 150) % 360;
function renderTimeline(focusTopic) {
  const A = flag('debate_display') === 'dropdown';
  const inEra = (e, d) => d.era.start >= e.start && d.era.start < e.end;
  const topicsIn = e => D.topics.filter(t => t.era.start >= e.start && t.era.start < e.end);
  const debateLine = d => A
    ? `<button class="btn ghost" data-action="pick-debate" data-id="${d.id}" type="button">${esc(d.title)}</button>`
    : `<a class="btn ghost" href="#/debate/${d.id}">${esc(d.title)}</a>`;
  const inEraT = e => D.topics.filter(t => topicEra(t) === e.id);
  const total = D.eras.at(-1).end - D.eras[0].start;
  const tile = (e, i, ts, ds, years) => `<details class="era" style="--h:${hue(i)}" ${focusTopic && ts.some(t => t.id === focusTopic) ? 'open' : ''} id="era-${e.id}">
      <summary><span><span class="en serif">${esc(e.label)}</span>${years ? `<span class="years">${years}</span>` : ''}</span><span class="n serif">${ts.length}</span></summary>
      ${ts.map(t => `<p><strong>Topic:</strong> <a href="#/t/${t.id}">${esc(t.title)}</a></p>`).join('')}
      ${ds ? `<details><summary class="btn ghost">Debates (${ds.length})</summary>${ds.length ? ds.map(debateLine).join('<br>') : '<p class="muted">None in this era.</p>'}</details>` : ''}
    </details>`;
  const portrait = `<div class="strip" aria-hidden="true">${D.eras.map((e, i) => `<i style="--h:${hue(i)};width:${(e.end - e.start) / total * 100}%"></i>`).join('')}</div>
    <div class="muted strip-y"><span>${D.eras[0].start}</span><span>${D.eras.at(-1).end}</span></div>
    <div class="eras">${D.eras.map((e, i) => tile(e, i, inEraT(e), D.debates.filter(d => inEra(e, d)), `${e.start}–${e.end}`)).join('')}
    ${tile({ id: 'none', label: 'No fixed era (method topics)' }, 5, D.topics.filter(t => topicEra(t) === 'none'), null, '')}</div>
    <div class="stats"><div><b class="serif">${D.topics.length}</b><span>topics</span></div><div><b class="serif">${D.debates.length}</b><span>debates</span></div><div><b class="serif">${(INDEX ??= buildIndex()).length}</b><span>key terms</span></div></div>`;
  const min = D.eras[0].start, max = D.eras.at(-1).end, PX = 4, W = (max - min) * PX, x = y => (y - min) * PX;
  const yrs = []; for (let y = Math.ceil(min / 50) * 50; y <= max; y += 50) yrs.push(y);
  const landscape = `<div class="band-wrap"><div class="band" style="width:${W}px">
    ${yrs.map(y => `<div class="yr" style="left:${x(y)}px">${y}</div>`).join('')}
    ${D.eras.map((e, i) => `<button class="era-a" style="--h:${hue(i)};left:${x(e.start)}px;width:${(e.end - e.start) * PX}px" data-action="era-card" data-id="${e.id}" type="button">${esc(e.label)}<br><span class="years" style="margin:0">${e.start}–${e.end}</span></button>`).join('')}
    ${D.debates.map(d => `<button class="mk" style="left:${x(d.era.start)}px" data-action="${A ? 'pick-debate' : 'open-debate'}" data-id="${d.id}" type="button" aria-label="Debate: ${esc(d.title)}">${d.era.start}</button>`).join('')}
  </div></div><div id="tlCard"></div>`;
  const dropdown = A ? `<label class="muted" for="dbSel">Debates</label>
    <select id="dbSel" data-action="debate-select"><option value="">Choose a debate…</option>${D.debates.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}</select><div id="dbCard"></div>` : '';
  view.innerHTML = `<h1 class="serif">Timeline</h1>${dropdown}<div class="tl-port">${portrait}</div><div class="tl-land">${landscape}</div>`;
  if (focusTopic) $(`details.era[open]`)?.scrollIntoView();
}

/* ---------- index of all key terms ---------- */
let INDEX = null;
const termKey = t => t.toLowerCase().replace(/isation/g, 'ization').replace(/[-\s]+/g, ' ').trim();
function buildIndex() {
  const m = new Map();
  const entry = (term) => { const k = termKey(term); if (!m.has(k)) m.set(k, { term, defs: [], topics: new Set(), sections: [] }); return m.get(k); };
  for (const t of D.topics) {
    for (const k of t.keyTerms || []) entry(k).topics.add(t.id);
    for (const sec of t.sections) for (const g of sec.glossary || []) {
      const e = entry(g.term); e.term = g.term; e.topics.add(t.id); e.sections.push({ tid: t.id, sid: sec.id, title: sec.title });
      if (!e.defs.includes(g.definition)) e.defs.push(g.definition);
      e.src ??= sec.sources;
    }
  }
  // Terms without a glossary entry take their definition and source from content/terms.json.
  for (const [k, e] of m) {
    const x = (D.terms || {})[k]; if (!x || e.defs.length) continue;
    e.defs.push(x.definition);
    const [tid, sid] = x.ref.split('/'), sec = topic(tid)?.sections.find(y => y.id === sid);
    if (sec) { e.src = sec.sources; e.sections.push({ tid, sid, title: sec.title }); }
  }
  const letter = t => { const c = t.trim()[0]?.toUpperCase() ?? '#'; return /[A-Z]/.test(c) ? c : '#'; };
  return [...m.values()].map(e => ({ ...e, term: e.term[0].toUpperCase() + e.term.slice(1), letter: letter(e.term) }))
    .sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
}
function indexList(q) {
  const f = q.trim().toLowerCase();
  const list = INDEX.filter(e => !f || e.term.toLowerCase().includes(f));
  if (!list.length) return { html: '<p class="muted">No terms match.</p>', letters: [] };
  const letters = [...new Set(list.map(e => e.letter))];
  const html = letters.map(L => `<h2 id="L-${L === '#' ? 'num' : L}">${L}</h2>` + list.filter(e => e.letter === L).map(e => `<details class="term-entry"><summary>${esc(e.term)}</summary>
      ${e.defs.map(d => `<p>${esc(d)}</p>`).join('')}
      <div class="group-title">Topics</div><p>${[...e.topics].map(id => `<a href="#/t/${id}">${esc(topic(id).title)}</a>`).join(' · ')}</p>
      ${e.src ? `<div class="group-title">Source</div>${srcList(e.src)}` : ''}
      ${e.sections.length ? `<div class="group-title">Sections</div><p>${e.sections.map(x => `<a href="#/s/${x.tid}/${x.sid}">${esc(x.title)}</a>`).join(' · ')}</p>` : ''}</details>`).join('')).join('');
  return { html, letters };
}
function renderIndex() {
  INDEX ??= buildIndex();
  view.innerHTML = `<h1>Index</h1><p class="muted">${INDEX.length} key terms from all topics.</p>
    <input class="search" id="iq" type="search" placeholder="Filter terms…" aria-label="Filter terms" autocomplete="off">
    <nav class="letters" id="letters" aria-label="Jump to letter"></nav><div id="indexList"></div>`;
  const draw = () => { const r = indexList($('#iq').value);
    $('#indexList').innerHTML = r.html;
    $('#letters').innerHTML = r.letters.map(L => `<button type="button" class="btn ghost" data-action="jump-letter" data-letter="${L === '#' ? 'num' : L}" aria-label="Jump to ${L}">${L}</button>`).join(''); };
  $('#iq').oninput = draw; draw();
}

function renderSettings() {
  const radio = (name, label, opts) => `<fieldset><legend>${label}</legend>${opts.map(([v, l]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${v}" ${String(flag(name)) === String(v) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>`;
  view.innerHTML = `<h1>Settings</h1>
    ${radio('theme', 'Theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']])}
    ${radio('debate_display', 'Debate display on timeline', [['dropdown', 'A: dropdown at top'], ['page', 'B: own page']])}
    ${radio('timeline_button', '“Show on timeline” button', [['jump', 'Jump to the era on the timeline'], ['sheet', 'Show era info in a sheet']])}
    <p class="muted">Settings are stored on this device only.</p>
    <p class="muted" id="ver">Version ${VERSION} · released ${RELEASED} · ${D.topics.length} topics, ${D.debates.length} debates</p>`;
  if (window.caches) caches.keys().then(k => { const c = k.filter(x => x.startsWith('csref-')).join(', '); if (c) $('#ver').textContent += ` · cache ${c}`; });
}

const notFound = () => { view.innerHTML = '<h1>Not found</h1><p><a href="#/">Back to start</a></p>'; };

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action, id = el.dataset.id;
  const sec = () => { const c = $('#card'); const t = topic(c.dataset.tid); return { t, s: t.sections.find(x => x.id === c.dataset.sid) }; };
  if (a === 'close-sheet') closeSheet();
  else if (a === 'jump-letter') document.getElementById('L-' + el.dataset.letter)?.scrollIntoView({ block: 'start' });
  else if (a === 'era-chip') { F.home.era = id; refreshList('home'); }
  else if (a === 'reset-filters') {
    const k = el.dataset.kind; Object.assign(F[k], k === 'home' ? { era: 'all', theme: 'all', sort: 'default' } : { q: '', type: 'all', era: 'all', theme: 'all', sort: 'default' });
    el.closest('details').querySelectorAll('select').forEach(x => { x.value = x.dataset.filter === 'sort' ? 'default' : 'all'; });
    const qi = el.closest('details').querySelector('input'); if (qi) qi.value = '';
    refreshList(k);
  }
  else if (a === 'recent') {
    const r = get('recent', []).filter(x => topic(x.topicId)?.sections.some(s => s.id === x.sectionId));
    openSheet('Recently viewed', r.length ? r.map(x => { const t = topic(x.topicId), s = t.sections.find(y => y.id === x.sectionId);
      return `<a class="card" href="#/s/${t.id}/${s.id}"><h3>${esc(s.title)}</h3><div class="muted">${esc(t.title)}</div></a>`; }).join('') : '<p class="muted">Nothing viewed yet.</p>');
  }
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
  if (t.dataset.filter) { F[t.dataset.kind][t.dataset.filter] = t.value; refreshList(t.dataset.kind); }
  else if (t.name === 'theme' || t.name === 'debate_display' || t.name === 'timeline_button') { set(t.name, t.value); if (t.name === 'theme') applyTheme(); }
  else if (t.id === 'dbSel') { const d = debate(t.value); $('#dbCard').innerHTML = d ? debateCard(d) : ''; }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset.filter === 'q') { F.deb.q = t.value; refreshList('deb'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* ---------- router ---------- */
function route() {
  stopSpeech(); closeSheet();
  const [, p, a, b] = (location.hash || '#/').split('/');
  const tab = { '': 'home', t: 'home', s: 'home', search: 'search', timeline: 'timeline', debates: 'debates', debate: 'debates', settings: 'settings', index: 'home' }[p ?? ''] ?? 'home';
  document.querySelectorAll('.tabs a').forEach(l => l.toggleAttribute('aria-current', l.dataset.tab === tab) || l.removeAttribute('aria-current'));
  document.querySelectorAll('.tabs a').forEach(l => { if (l.dataset.tab === tab) l.setAttribute('aria-current', 'page'); });
  $('#back').hidden = !p; $('#next').hidden = true;
  if (p === 's') renderSection(a, b);
  else if (p === 't') renderTopic(a);
  else if (p === 'search') renderHome(false, true);
  else if (p === 'timeline') { renderTimeline(sessionStorage.getItem('csref:focus')); sessionStorage.removeItem('csref:focus'); }
  else if (p === 'debates') renderDebates();
  else if (p === 'debate') renderDebate(a);
  else if (p === 'settings') renderSettings();
  else if (p === 'index') renderIndex();
  else renderHome();
  if (p !== 'search' && p) scrollTo(0, 0);
}

$('#back').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };

async function init() {
  applyTheme();
  try {
    const [topics, debates, eras, themes, terms] = await Promise.all(['topics', 'debates', 'eras', 'themes', 'terms'].map(n => fetch(`content/${n}.json`).then(r => r.json())));
    D = { topics, debates, eras, themes, terms };
  } catch { view.innerHTML = '<h1>Content could not be loaded</h1><p>Open the app once while online.</p>'; return; }
  addEventListener('hashchange', route); route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
