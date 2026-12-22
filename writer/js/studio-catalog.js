// Presentation-only helpers: membership never renames a document, title matching is only a default.
const normalize = s => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
const baseCycles = [
  { id: 'vysotka', name: 'Высотка' },
  { id: 'crime', name: 'С кем я, черт возьми, связалась' },
];
export function studioCycles(settings = {}) {
  const saved = Array.isArray(settings.studioCycles) ? settings.studioCycles : [];
  const all = new Map(baseCycles.map(x => [x.id, x]));
  for (const x of saved) if (x && typeof x.id === 'string' && typeof x.name === 'string' && x.name.trim()) all.set(x.id, {id:x.id, name:x.name.trim()});
  return [...all.values()];
}
export function bookCycle(b = {}) {
  if (typeof b.studioCycleId === 'string') return b.studioCycleId; // explicit "without cycle" is respected
  const t = normalize(b.title);
  if (/^роман с проживанием(?:$|[\s:.,—–-])/.test(t)) return 'vysotka';
  if (/^(альпийский развод|звериная тропа для двоих|развод для черной вдовы)(?:$|[\s:.,—–-])/.test(t)) return 'crime';
  return '';
}
export const cycleName = (b, settings) => studioCycles(settings).find(x => x.id === bookCycle(b))?.name || '';
export const isActiveBook = b => !b.archived && (b.status || 'progress') === 'progress';
export function filteredBooks(books, {cycle='all', status='all', query=''}, settings) {
  const q = normalize(query);
  return books.filter(b => (cycle === 'all' || (bookCycle(b) || 'none') === cycle) &&
    (status === 'all' || (b.status || 'progress') === status) &&
    (!q || normalize(b.title + ' ' + cycleName(b, settings)).includes(q)));
}
// Decimal-numbered or non-numbered parts stay in the table; they are not extra numbered chapters.
export function chapterNumber(title) {
  const m = /^\s*глава\s+(\d+)(?!\d|[.,]\d)(?=$|\s|[.:,;!?—–-])/i.exec(String(title || ''));
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
export function manuscriptParts(b={}) {
  return (b.tabs || []).filter(t => t.counted !== false && /^\s*(пролог|глава|эпилог)(?=$|[\s\d.:,;!?—–-])/i.test(t.title || ''));
}
export function partVolume(t) { return Number.isFinite(t?.bodyChars) ? t.bodyChars : Number.isFinite(t?.chars) ? t.chars : null; }
export function studioProgress(b={}) {
  const parts = manuscriptParts(b);
  const numberMap = new Map();
  for (const t of parts) {
    const n=chapterNumber(t.title); if(n == null) continue;
    const prev = numberMap.get(n);
    if (!prev || ((partVolume(prev)||0) === 0 && (partVolume(t)||0)>0)) numberMap.set(n,t);
  }
  const written = [...numberMap.values()].filter(t=> (partVolume(t)||0)>0).length;
  const planned = Math.max(0, Math.min(1000, Math.trunc(Number(b.planChapters)||0)));
  const highest = Math.max(0,...numberMap.keys());
  const plan = Math.max(planned,highest);
  const exact = parts.length > 0 && parts.every(t=>Number.isFinite(t.bodyChars));
  const body = exact ? parts.reduce((n,t)=>n+t.bodyChars,0) : (Number.isFinite(b.chars)?b.chars:null);
  return {parts, numberMap, written, planned, plan, exact, body, extras:parts.filter(t=>chapterNumber(t.title)==null)};
}
// Prefer the real writing place, then most recently modified. A selected tab stays selected until another is opened.
export function chooseFocus(books, requestedId, lastWritingBookId) {
  const active=books.filter(isActiveBook);
  return active.find(b=>b.id===requestedId) || active.find(b=>b.id===lastWritingBookId) ||
    [...active].sort((a,b)=>String(b.modifiedTime||b.createdAt||'').localeCompare(String(a.modifiedTime||a.createdAt||'')))[0] || null;
}
