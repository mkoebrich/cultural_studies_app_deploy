// Full-text search over topics, sections, glossary terms, debates and eras.
const norm = s => String(s || '').toLowerCase();

function snippet(text, tokens) {
  const t = String(text || '');
  const i = Math.max(0, Math.min(...tokens.map(k => norm(t).indexOf(k)).filter(n => n >= 0)));
  return (i > 40 ? '…' : '') + t.slice(Math.max(0, i - 40), i + 100) + (t.length > i + 100 ? '…' : '');
}

export function search(q, { topics, debates, eras }) {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  const out = { Topics: [], Sections: [], 'Glossary terms': [], Debates: [], Eras: [] };
  if (!tokens.length) return out;
  const hit = text => tokens.every(k => norm(text).includes(k));
  for (const t of topics) {
    const tt = [t.title, ...(t.keyTerms || [])].join(' ');
    if (hit(tt)) out.Topics.push({ title: t.title, text: t.era.label, href: `#/t/${t.id}` });
    for (const s of t.sections) {
      const body = [s.title, s.keyStatement, ...s.body].join(' ');
      if (hit(body)) out.Sections.push({ title: s.title, text: snippet(body, tokens), meta: t.title, href: `#/s/${t.id}/${s.id}` });
      for (const g of s.glossary || []) {
        if (hit(g.term + ' ' + g.definition)) out['Glossary terms'].push({ title: g.term, text: g.definition, meta: t.title, href: `#/s/${t.id}/${s.id}` });
      }
    }
  }
  for (const d of debates) if (hit(d.title + ' ' + d.summary)) out.Debates.push({ title: d.title, text: snippet(d.summary, tokens), href: `#/debate/${d.id}` });
  for (const e of eras) if (hit(`${e.label} ${e.start} ${e.end}`)) out.Eras.push({ title: e.label, text: `${e.start}–${e.end}`, href: '#/timeline' });
  return out;
}
