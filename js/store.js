// localStorage wrapper: settings, feature flags, "Recently viewed", seen sections.
const P = 'csref:';
export const DEFAULTS = { theme: 'system', show_progress: false, debate_display: 'dropdown', timeline_button: 'jump' };

export const get = (k, d) => {
  try { const v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch { return d; }
};
export const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* private mode: ignore */ } };
export const flag = k => get(k, DEFAULTS[k]);

export function addRecent(topicId, sectionId) {
  const r = get('recent', []).filter(x => !(x.topicId === topicId && x.sectionId === sectionId));
  r.unshift({ topicId, sectionId });
  set('recent', r.slice(0, 5));
}
export function markSeen(topicId, sectionId) {
  const s = get('seen', []), key = topicId + '/' + sectionId;
  if (!s.includes(key)) set('seen', [...s, key]);
}
export const seenCount = topic => {
  const s = get('seen', []);
  return topic.sections.filter(x => s.includes(topic.id + '/' + x.id)).length;
};
