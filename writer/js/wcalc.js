// Расчёты писательского приложения: знаки, прогресс, конкурсы, прогнозы. Чистые функции, проверены тестами.
import { addDays, diffDays, r2 } from '../../js/calc.js';
import { chapterNumber, studioProgress, partVolume } from './studio-catalog.js';

// Знаки с пробелами, как на Литнете: все символы текста, кроме переносов строк/абзацев.
export function countChars(text) {
  return (text || '').replace(/[\r\n\u000b\u000c\u2028\u2029]/g, '').length;
}

// Body count for the studio. Remove only an unmistakable heading matching the tab.
export function manuscriptBodyChars(title, text, firstStyle = '') {
  const raw = String(text || '');
  const lines = raw.split(/[\r\n\u000b\u000c\u2028\u2029]/);
  const first = lines.findIndex(x=>x.trim());
  if (first < 0) return 0;
  const h=lines[first].trim().replace(/^#+\s*/, '');
  const clean = v => String(v||'').trim().toLowerCase().replace(/ё/g,'е').replace(/[.\s]+$/, '');
  const tab = clean(title), heading = clean(h);
  const n = chapterNumber(title), hn = chapterNumber(h);
  const exact = heading === tab;
  const named = /^(HEADING_[1-6]|TITLE|SUBTITLE)$/.test(firstStyle);
  const matched = (n != null && hn === n && (/^глава\s+\d+\s*[.:—–-]/i.test(h) || named || /^#/.test(lines[first].trim()))) ||
    (/^(пролог|эпилог)(?:$|\s)/i.test(tab) && heading.split(/[\s.:—–-]/)[0] === tab.split(/[\s.:—–-]/)[0] && named);
  if (/^(пролог|глава|эпилог)(?=$|[\s\d.:—–-])/i.test(tab) && h.length <= 120 && (exact || matched)) lines.splice(first,1);
  return countChars(lines.join(''));
}

// Какие вкладки считаются текстом книги: «Пролог», «Глава …», «Эпилог», «От автора». Синопсис, персонажи, заметки — нет.
export const isBookTab = (title) => /^\s*(пролог|глава|эпилог|от автора)/i.test(title || '');

// Google Документ (Docs API, includeTabsContent=true) → {total, tabs:[{title, chars, counted}]}.
// В сумму идут только главы рукописи (Пролог, Главы, Эпилог); документ из одной вкладки — целиком.
export function charsFromDocsJson(doc) {
  const textOf = (content) => {
    let t = '';
    for (const el of content || []) {
      if (el.paragraph) for (const pe of el.paragraph.elements || []) t += pe.textRun?.content || '';
      if (el.table) for (const row of el.table.tableRows || []) for (const cell of row.tableCells || []) t += textOf(cell.content);
      if (el.tableOfContents) t += textOf(el.tableOfContents.content);
    }
    return t;
  };
  const tabs = [], svc = {};
  // текст аннотации и синопсиса — чтобы показывать их в карточке книги без загрузки документа
  const svcText = (t) => t.replace(/\u000b/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean).filter((x, i) => !(i === 0 && /^(синопсис|аннотация)\.?$/i.test(x))).join('\n').slice(0, 30000);
  const walk = (list) => {
    for (const tab of list || []) {
      const title = tab.tabProperties?.title || 'Без названия', text = textOf(tab.documentTab?.body?.content);
      // первая строка главы (без названия) — чтобы таблица глав читалась как содержание книги
      const lines = text.replace(/\u000b/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
      if (lines[0] && lines[0].length <= 80 && (/^(пролог|эпилог|глава|часть)(?=[\s.,:;!?\d]|$)/i.test(lines[0]) || lines[0].replace(/[.\s]+$/, '') === title.trim())) lines.shift();
      const tabId = tab.tabProperties?.tabId;
      const firstParagraph = (tab.documentTab?.body?.content || []).find(e => (e.paragraph?.elements || []).some(x => (x.textRun?.content || '').trim()));
      tabs.push({ title, ...(tabId ? { tabId } : {}), chars: countChars(text), bodyChars: manuscriptBodyChars(title,text,firstParagraph?.paragraph?.paragraphStyle?.namedStyleType), lead: (lines[0] || '').slice(0, 160) });
      if (/^\s*синопсис/i.test(title) && svc.synopsis == null) svc.synopsis = svcText(text);
      if (/^\s*аннотац/i.test(title) && svc.annotation == null) svc.annotation = svcText(text);
      walk(tab.childTabs);
    }
  };
  if (doc.tabs?.length) walk(doc.tabs);
  else return { total: countChars(textOf(doc.body?.content)), tabs: [{ title: doc.title || 'Документ', chars: countChars(textOf(doc.body?.content)), bodyChars: countChars(textOf(doc.body?.content)), counted: true }] };
  // объём книги — только то, что идёт в рукопись: «Пролог», «Глава …», «Эпилог» («От автора» — нет).
  // Промты, черновики, каркас и другие вкладки не считаются. Исключение — обычный документ из одной вкладки:
  // там весь текст и есть книга.
  const svcTab = (t) => /^\s*(идея|каркас|персонажи|синопсис|аннотац|промт|промпт)/i.test(t);
  const single = tabs.length === 1 && !svcTab(tabs[0].title);
  for (const t of tabs) t.counted = single || isBookTab(t.title);
  const inMs = (t) => t.counted && !/^\s*от автора/i.test(t.title);
  return { total: tabs.filter(inMs).reduce((a, t) => a + t.chars, 0), tabs, svc };
}

// Прирост по версиям Документа, где кроме рукописи есть промты, каркас, черновики. Версия Диска — весь текст подряд,
// и перед каждой вкладкой Google ставит строку с её названием. По этим строкам текст версии делится на вкладки
// (названия берём у нынешних вкладок, по порядку; вкладок, которых тогда ещё не было, просто нет), и считается
// только то, что под «Прологом», «Главами», «Эпилогом». Так черновик главы, написанный сперва во вкладке с промтом
// и потом перенесённый в главу, не считается написанным раньше времени.
// Если названий в тексте не нашлось — запасной путь: строки сверяются с нынешним текстом вкладок.
// Возвращает функцию: текст версии → знаков рукописи.
// номер главы по строке-заголовку: «Пролог» — 0, «Глава 5», «ГЛАВА 5.» — 5, «Эпилог» — 10000; иначе null
const headNum = (k) => { if (k.length > 60) return null; const m = /^(?:(пролог)|(эпилог)|глава\s*(\d{1,3}))(?![а-яё\d])/.exec(k); return m ? (m[1] ? 0 : m[2] ? 10000 : Number(m[3])) : null; };
export function manuscriptCounter(doc) {
  const { tabs } = charsFromDocsJson(doc);
  const texts = [];
  const textOf = (content) => (content || []).map((el) => el.paragraph ? (el.paragraph.elements || []).map((pe) => pe.textRun?.content || '').join('') : el.table ? (el.table.tableRows || []).flatMap((r) => r.tableCells || []).map((c) => textOf(c.content)).join('\n') : '').join('');
  const walk = (list) => { for (const t of list || []) { texts.push(textOf(t.documentTab?.body?.content)); walk(t.childTabs); } };
  walk(doc.tabs);
  const key = (l) => l.replace(/^\s*(?:[*\-–—•●◦▪]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const inMs = tabs.map((t) => t.counted && !/^\s*от автора/i.test(t.title));
  const byTitle = new Map();
  tabs.forEach((t, i) => { const k = key(t.title); if (k) byTitle.set(k, [...(byTitle.get(k) || []), i]); });
  const ms = new Set(), other = new Set();
  tabs.forEach((t, i) => { for (const l of String(texts[i] || '').split(/[\n\u000b]/)) { const k = key(l); if (k.length >= 3) (inMs[i] ? ms : other).add(k); } });
  const split = (plain) => String(plain || '').replace(/^\uFEFF/, '').split(/\r?\n|[\u000b\u000c\u2028\u2029]/);
  // первая непустая строка каждой вкладки: настоящее название вкладки в тексте версии обычно стоит прямо перед ней
  // (у глав это строка «Глава N», поэтому «Глава 3» в каркасе или в черновике названием вкладки не считается)
  const firstKey = texts.map((t) => String(t || '').split(/[\n\u000b]/).map(key).find(Boolean) || '');
  // лучшая цепочка строк-названий, идущих в том же порядке, что и вкладки
  const chainOf = (lines) => {
    const keys = lines.map(key), cand = [];
    keys.forEach((k, li) => {
      const ids = byTitle.get(k);
      if (!ids) return;
      let nx = li + 1; while (nx < keys.length && !keys[nx]) nx++;
      // название вкладки-главы в тексте версии стоит прямо перед заголовком самой главы («Глава 5» → «ГЛАВА 5. …»);
      // строка «Глава 5» в каркасе или в черновике, за которой идёт обычный текст, — не название вкладки
      const hn = headNum(k);
      if (hn != null && headNum(keys[nx] || '') !== hn) return;
      for (const ti of [...ids].reverse()) cand.push({ li, ti, w: 1 + (firstKey[ti] && keys[nx] === firstKey[ti] ? 2 : 0) });
    });
    const len = cand.map((x) => x.w), prev = cand.map(() => -1);
    let best = -1;
    for (let a = 0; a < cand.length; a++) {
      for (let b = 0; b < a; b++) if (cand[b].li < cand[a].li && cand[b].ti < cand[a].ti && len[b] + cand[a].w > len[a]) { len[a] = len[b] + cand[a].w; prev[a] = b; }
      if (best < 0 || len[a] > len[best]) best = a;
    }
    const out = [];
    for (let x = best; x >= 0; x = prev[x]) out.unshift(cand[x]);
    return out;
  };
  const byLines = (lines) => {
    const head = (k) => k.length <= 60 && /^(пролог|эпилог|глава\s*\d+|часть\s)/.test(k) && !other.has(k);
    const cls = lines.map((l) => { const k = key(l); if (k.length < 3) return null; if (head(k)) return true; const a = ms.has(k), b = other.has(k); return a === b ? null : a; });
    let last = cls.find((x) => x != null) ?? true, n = 0;
    lines.forEach((l, i) => { if (cls[i] != null) last = cls[i]; if (last) n += l.length; });
    return n;
  };
  // запасной путь, если в тексте версии нет строк-названий вкладок: рукопись начинается с заголовков глав
  // («Пролог», «Глава 5», «ГЛАВА 5.»), идущих по возрастанию; строка, которая есть только в промтах, каркасе
  // и других служебных вкладках, значит — рукопись кончилась (до следующего заголовка главы)
  const byHeads = (lines, skip = new Set()) => {
    const keys = lines.map(key), cand = [];
    keys.forEach((k, li) => {
      if (skip.has(li)) return;
      const num = headNum(k);
      if (num != null) cand.push({ li, num });
    });
    // вес заголовка — сколько после него строк, которые и сейчас есть в рукописи (до первой строки из промтов/каркаса):
    // так настоящая глава перевешивает строку «Глава 5» в каркасе или в плане
    cand.forEach((x, i) => { let L = 0; for (let j = x.li + 1; j < (cand[i + 1]?.li ?? lines.length); j++) { const k = keys[j]; if (k.length >= 3 && other.has(k) && !ms.has(k)) break; if (ms.has(k)) L += lines[j].length; } x.len = L; });
    const best = cand.map((x) => x.len), prev = cand.map(() => -1);
    let top = -1;
    for (let a = 0; a < cand.length; a++) {
      for (let b = 0; b < a; b++) if (cand[b].num < cand[a].num && best[b] + cand[a].len > best[a]) { best[a] = best[b] + cand[a].len; prev[a] = b; }
      if (top < 0 || best[a] > best[top]) top = a;
    }
    const heads = new Set();
    for (let x = top; x >= 0; x = prev[x]) heads.add(cand[x].li);
    let n = 0, cur = false;
    lines.forEach((l, li) => {
      const k = keys[li];
      if (skip.has(li)) return; // строка-название вкладки — не текст
      if (heads.has(li)) cur = true;
      else if (k.length >= 3 && other.has(k) && !ms.has(k)) cur = false;
      if (cur) n += l.length;
    });
    return n;
  };
  // считает и по названиям вкладок (если они есть в тексте), и по заголовкам глав — прирост берётся одним способом
  const count = (plain) => {
    const lines = split(plain), chain = chainOf(lines);
    if (tabs.length < 2) return { titles: byLines(lines), heads: byLines(lines) };
    // названия только глав совпадают с их первыми строками — это ещё не значит, что названия вкладок в тексте есть
    const needOther = inMs.some((x) => !x) && !chain.some((x) => !inMs[x.ti]);
    if (needOther || chain.length < Math.max(2, Math.ceil(tabs.length * 0.3))) return { titles: null, heads: byHeads(lines) };
    const heads = byHeads(lines, new Set(chain.map((x) => x.li)));
    let n = 0, c = 0, cur = false; // до первой вкладки — не рукопись
    lines.forEach((l, li) => {
      if (c < chain.length && chain[c].li === li) { cur = inMs[chain[c].ti]; c++; return; } // строка-название вкладки — не текст
      if (cur) n += l.length;
    });
    return { titles: n, heads };
  };
  count.dual = true;
  return count;
}
// прирост между двумя подсчётами одного способа: по названиям вкладок, если они есть в обеих версиях, иначе — по заголовкам глав
export function gainOf(now, old) {
  if (typeof now === 'number') return { gain: now - old, mode: 'весь текст' };
  if (now.titles != null && old.titles != null) return { gain: now.titles - old.titles, mode: 'по вкладкам' };
  return { gain: now.heads - old.heads, mode: 'по заголовкам глав' };
}

// Word (.docx): word/document.xml → число знаков (текст в <w:t>, табуляция = 1 знак)
export function charsFromDocxXml(xml) {
  const decode = (s) =>
    s.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(lt|gt|quot|apos|amp));/g, (m, hex, dec, name) => {
      if (name) return { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[name];
      const cp = hex !== undefined ? parseInt(hex, 16) : parseInt(dec, 10);
      const valid =
        cp === 0x9 || cp === 0xa || cp === 0xd ||
        (cp >= 0x20 && cp <= 0xd7ff) ||
        (cp >= 0xe000 && cp <= 0xfffd) ||
        (cp >= 0x10000 && cp <= 0x10ffff);
      if (!valid) return m;
      return String.fromCodePoint(cp);
    });
  let n = 0;
  const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>/g;
  let m;
  while ((m = re.exec(xml))) n += m[1] !== undefined ? countChars(decode(m[1])) : 1;
  return n;
}

// История знаков книги: {'ГГГГ-ММ-ДД': знаков на конец дня}. Храним последние 400 дней.
export function recordProgress(history, date, chars) {
  const h = { ...(history || {}), [date]: chars };
  const keys = Object.keys(h).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete h[k];
  return h;
}
// Сколько знаков было на конец дня date (последняя запись не позже date)
export function charsAt(history, date) {
  let v = null;
  for (const k of Object.keys(history || {}).sort()) { if (k <= date) v = history[k]; else break; }
  return v;
}
// Прирост за последние `days` дней, считая сегодня: сейчас − на конец дня (today − days).
// «Сегодня» (days = 1) — только если есть запись за вчера: если знаки не обновлялись несколько дней,
// прирост за эти дни нельзя приписать сегодняшнему дню (он виден отдельно — lastGain).
export function written(history, today, days = 1) {
  const now = charsAt(history, today);
  if (now == null) return 0;
  if (days === 1) {
    const prev = Object.keys(history || {}).filter((k) => k < today).sort().pop();
    if (prev && prev < addDays(today, -1)) return 0;
  }
  const before = charsAt(history, addDays(today, -days));
  if (before == null) {
    const first = Object.keys(history || {}).sort()[0];
    // нет записи до периода: первая запись — точка отсчёта, а не «написано с нуля»
    return first > addDays(today, -days) ? now - history[first] : 0;
  }
  return now - before;
}
// Написано сегодня: знаков сейчас − знаков на начало сегодняшнего дня (dayStart считается по истории версий файла)
export function writtenToday(book, today) { return Math.max(0, writtenTodayRaw(book, today)); }
function writtenTodayRaw(book, today) {
  if (book.dayStart && book.dayStart.date === today && book.chars != null) return Math.max(0, book.chars - book.dayStart.chars);
  return written(book.history, today, 1);
}
// Написано за 7 дней (сегодня и 6 дней до него): от начала недели по истории версий файла
export function writtenWeek(book, today) { return Math.max(0, writtenWeekRaw(book, today)); }
function writtenWeekRaw(book, today) {
  if (book.weekStart && book.weekStart.date === today && book.weekStart.chars != null && book.chars != null) return Math.max(0, book.chars - book.weekStart.chars);
  return written(book.history, today, 7);
}
// Написано за текущий месяц: по истории знаков, а если история началась уже в этом месяце —
// по истории версий файла (monthStart, считается при обновлении); не меньше, чем написано сегодня
export function writtenMonth(book, today) {
  const h = book.history || {}, from = today.slice(0, 8) + '01', keys = Object.keys(h).sort();
  const now = book.chars ?? charsAt(h, today);
  if (now == null) return 0;
  if (keys.some((k) => k < from)) return Math.max(0, now - charsAt(h, addDays(from, -1)));
  if (book.monthStart && (book.monthStart.date === today || book.monthStart.from === from) && book.monthStart.chars != null) return Math.max(0, now - book.monthStart.chars);
  const first = keys.find((k) => k >= from);
  return Math.max(first ? Math.max(0, now - h[first]) : 0, writtenToday(book, today));
}
// Прирост с прошлого обновления (если оно было раньше вчерашнего дня): {date, gain}
export function lastGain(history, today) {
  const now = charsAt(history, today);
  const prev = Object.keys(history || {}).filter((k) => k < today).sort().pop();
  if (now == null || !prev || prev >= addDays(today, -1)) return null;
  return { date: prev, gain: now - history[prev] };
}
// Темп: знаков в день за последние `window` дней (не меньше 0)
export function pace(history, today, window = 14) {
  const keys = Object.keys(history || {}).sort();
  if (keys.length < 2) return 0;
  const from = addDays(today, -window);
  const startKey = [...keys].reverse().find((k) => k <= from) || keys[0];
  const days = Math.max(1, diffDays(startKey, today));
  return Math.max(0, (charsAt(history, today) - history[startKey]) / days);
}
// Когда будет набран объём target при текущем темпе (или null)
export function forecastDate(history, today, target, window = 14) {
  const now = charsAt(history, today) ?? 0;
  if (now >= target) return today;
  const p = pace(history, today, window);
  if (p <= 0) return null;
  return addDays(today, Math.ceil((target - now) / p));
}

export const daysLeft = (today, end) => (end ? diffDays(today, end) : null);

// Конкурс: дни до конца, прогресс книги к минимальному объёму, сколько писать в день
export function contestStatus(contest, book, today) {
  const left = daysLeft(today, contest.end);
  const res = { daysLeft: left, ended: left != null && left < 0, chars: null, need: null, progress: null, perDay: null, forecast: null, onTrack: null };
  if (!book) return res;
  const hist = book.history || {};
  const chars = charsAt(hist, today) ?? book.chars ?? 0;
  res.chars = chars;
  const min = Number(contest.minChars) || 0;
  if (!min) return res;
  res.need = Math.max(0, min - chars);
  res.progress = Math.min(1, chars / min);
  res.perDay = left > 0 ? Math.ceil(res.need / left) : res.need;
  res.forecast = forecastDate(hist, today, min);
  res.onTrack = res.need === 0 || (res.forecast != null && contest.end != null && res.forecast <= contest.end);
  return res;
}

// «Жду ответа»: сколько дней жду, просрочено ли напоминание
export function waitingStatus(item, today) {
  const days = item.since ? diffDays(item.since, today) : 0;
  const remind = Number(item.remindDays) || 14;
  return { days, overdue: !item.done && days >= remind };
}

export { r2 };

// ---- выкладка глав по площадкам ----
// b.pub = { 'Глава 3': { 'Литнет': { date: '2026-10-07', planned: true } } }
// planned — отложенная публикация: до даты глава «запланирована», с этого дня считается выложенной сама.
// Старое поле b.published = { 'Глава 3': '2026-10-07' } — это выкладка на Литнете.
export const MAIN_PF = 'Литнет';
export function pubMap(b) {
  const m = {};
  for (const [ch, date] of Object.entries(b?.published || {})) if (date) m[ch] = { [MAIN_PF]: { date } };
  for (const [ch, pfs] of Object.entries(b?.pub || {})) {
    m[ch] = { ...(m[ch] || {}) };
    for (const [pf, v] of Object.entries(pfs || {})) { if (v && v.date) m[ch][pf] = v; else delete m[ch][pf]; }
    if (!Object.keys(m[ch]).length) delete m[ch];
  }
  return m;
}
// состояние одной отметки: done — выложена (в т. ч. отложенная, чей день настал), wait — запланирована
export const pubState = (v, today) => (!v || !v.date ? null : v.date <= today ? 'done' : 'wait');
// площадки книги для выкладки: сначала Литнет (если есть), затем остальные
// когда книга завершена для читателя: день выхода последней главы (или «От автора») на основной площадке;
// если ничего не запланировано позже — дата, когда дописала
export function releaseDate(b) {
  const pf = pubPlatforms(b)[0];
  const ds = Object.values(pubMap(b)).map((x) => x[pf]).filter((v) => v && v.date && !v.past).map((v) => v.date).sort();
  const last = ds[ds.length - 1] || '';
  const fin = b?.finishedAt || '';
  return last > fin ? last : fin || last || null;
}
export const isAuthorTab = (title) => /^\s*от автора/i.test(title || '');
export const pubPlatforms = (b) => { const p = (b?.platforms || []).length ? [...b.platforms] : [MAIN_PF]; return p.includes(MAIN_PF) ? [MAIN_PF, ...p.filter((x) => x !== MAIN_PF)] : p; };
// дата выкладки главы — первая дата, когда она вышла хоть на одной площадке (к сегодняшнему дню)
export function chapterOutDates(b, today) {
  const out = {};
  for (const [ch, pfs] of Object.entries(pubMap(b))) {
    const ds = Object.values(pfs).filter((v) => pubState(v, today) === 'done').map((v) => v.date).sort();
    if (ds.length) out[ch] = ds[0];
  }
  return out;
}
// запланированные отложенные публикации (ещё не вышли)
export function plannedPubs(b, today) {
  const r = [];
  for (const [ch, pfs] of Object.entries(pubMap(b))) for (const [pf, v] of Object.entries(pfs)) if (pubState(v, today) === 'wait') r.push({ ch, pf, date: v.date });
  return r.sort((x, y) => x.date.localeCompare(y.date));
}

// главы книги: вкладки документа, которые считаются, плюс главы, отмеченные вручную (книга без файла)
export function chapterList(b) {
  // только вкладки книги: «Пролог», «Глава …», «Эпилог», «От автора»; каркас, заметки, персонажи — не главы
  const tabs = (b.tabs || []).filter((t) => t.counted !== false && isBookTab(t.title)).map((t) => ({ title: t.title, chars: t.chars, ...(Number.isFinite(t.bodyChars) ? {bodyChars:t.bodyChars} : {}), lead: t.lead || '' }));
  const have = new Set(tabs.map((t) => t.title));
  // синопсис, аннотация и прочие служебные вкладки главами не показываем
  return [...tabs, ...Object.keys(pubMap(b)).filter((t) => !have.has(t) && !/^\s*(синопсис|аннотац)/i.test(t)).map((title) => ({ title, chars: null }))];
}
// написанные главы — вкладки «Пролог», «Глава …», «Эпилог» («От автора» главой не считаем)
export const writtenChapters = (b) => (b.tabs || []).filter((t) => t.counted !== false && /^\s*(пролог|глава|эпилог)/i.test(t.title)).length;

// ---- график выкладки: начало + дни недели (1 — пн … 7 — вс) ----
export const DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const dowOf = (d) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
// даты выкладки по графику с from (включительно), не больше n штук / не дальше 2 лет
export function scheduleDates(start, days, from, n) {
  const set = new Set((days || []).map(Number)), out = [];
  if (!start || !set.size) return out;
  let d = from > start ? from : start;
  for (let i = 0; i < 730 && out.length < n; i++, d = addDays(d, 1)) if (set.has(dowOf(d))) out.push(d);
  return out;
}
// Отложить несколько глав по графику: каждой — свой день выкладки начиная с from;
// дни, где на этой площадке уже стоит другая глава, пропускаем
export function planBySchedule(b, list, from, pf) {
  const pm = pubMap(b), mine = new Set(list);
  const busy = new Set(Object.entries(pm).filter(([ch]) => !mine.has(ch)).map(([, x]) => x[pf]?.date).filter(Boolean));
  const order = chapterList(b).map((t) => t.title);
  const sorted = [...list].sort((x, y) => (order.indexOf(x) + 1 || 1e9) - (order.indexOf(y) + 1 || 1e9));
  const dates = scheduleDates(b.publishStart, b.pubDays, from, sorted.length + busy.size + 1).filter((d) => !busy.has(d));
  return dates.length < sorted.length ? null : sorted.map((ch, i) => ({ ch, date: dates[i] }));
}
// План выкладки и написания книги — всё считается само, ручные даты (publishUntil, finishBy) имеют приоритет.
// slot «закрыт», если между прошлым днём графика и этим днём на основной площадке что-то вышло или стоит на таймере.
export function bookSchedule(b, today) {
  const pf = pubPlatforms(b)[0], pm = pubMap(b), chs = chapterList(b);
  const marks = Object.values(pm).map((x) => x[pf]?.date).filter(Boolean).sort();
  const planCh = Number(b.planChapters) || null, sp=studioProgress(b), written = sp.written;
  const out = Object.keys(chapterOutDates(b, today)).length;
  const marked = Object.values(pm).filter((x) => x[pf]?.date).length; // выложены или на таймере на основной площадке
  const days = b.pubDays || [];
  // свободные дни графика начиная с сегодня
  const back = scheduleDates(b.publishStart, days, addDays(today, -8), 8).filter((d) => d < today).pop() || addDays(today, -1);
  const free = [];
  let prev = back;
  for (const d of scheduleDates(b.publishStart, days, today, 400)) {
    if (!marks.some((m) => m > prev && m <= d)) free.push(d);
    prev = d;
    if (free.length >= 300) break;
  }
  const numberedMarks=new Set(Object.entries(pm).filter(([title,x])=>x[pf]?.date&&chapterNumber(title)!=null).map(([title])=>chapterNumber(title)));
  const extraPending=chs.filter(t=>chapterNumber(t.title)==null&&!pm[t.title]?.[pf]?.date).length;
  const remaining = planCh ? Math.max(0, planCh - numberedMarks.size) + extraPending : null;
  const lastMark = marks[marks.length - 1] || null;
  let untilAuto = null;
  if (planCh && b.publishStart && days.length) {
    const last = remaining > 0 ? free[remaining - 1] : null;
    untilAuto = [last, lastMark].filter(Boolean).sort().pop() || null;
  }
  // дописать: средний размер главы × план глав, по темпу письма
  let finishAuto = null;
  if (planCh && written >= 3 && written < planCh) {
    const numbered=[...sp.numberMap.values()].filter(t=>partVolume(t)>0);
    const avg=numbered.reduce((n,t)=>n+(partVolume(t)||0),0)/written;
    finishAuto = forecastDate(b.history || {}, today, Math.round((b.chars||0) + avg*(planCh-written)));
  }
  // следующая глава к выкладке: первая без отметки на основной площадке
  const nextCh = chs.find((t) => !pm[t.title]?.[pf]?.date)?.title || null;
  const next = (remaining == null || remaining > 0) && free[0] ? { date: free[0], ch: nextCh, pf } : null;
  // свободные дни графика (с сегодня) и главы без отметки на основной площадке — по порядку
  const queue = chs.filter((t) => !pm[t.title]?.[pf]?.date).map((t) => t.title);
  return { pf, planCh, written, out, marked, remaining, free: remaining == null ? free : free.slice(0, remaining), queue, untilAuto, until: b.publishUntil || untilAuto, finishAuto, finish: b.finishBy || finishAuto, next, doneWriting: !!planCh && written >= planCh };
}

// ---- знаки по дням: прирост за каждый день (по истории; сегодня — по началу дня) ----
// known=false — в этот день записи не было (прирост мог «уехать» в следующий день с записью)
export function dailyWritten(book, from, to, today) {
  const h = book.history || {}, out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (d === today) { out.push({ date: d, value: writtenToday(book, today), known: true }); continue; }
    const now = h[d], prev = charsAt(h, addDays(d, -1));
    out.push(now != null && prev != null ? { date: d, value: Math.max(0, now - prev), known: true } : { date: d, value: 0, known: false });
  }
  return out;
}
// сумма по нескольким книгам
export function dailyWrittenAll(books, from, to, today) {
  const rows = books.map((b) => dailyWritten(b, from, to, today));
  return rows.length ? rows[0].map((r, i) => ({ date: r.date, value: rows.reduce((s, x) => s + x[i].value, 0), known: rows.some((x) => x[i].known) })) : [];
}

// Прогноз дня завершения книги по оставшимся главам и рабочему графику.
// День старта включаем, если он отмечен. Срок ориентировочный; ничего не переносим в календаре.
// days: 1=пн ... 7=вс. Пустой список (сохраненная цель) означает все семь дней.
export function finishGoalForecast({ from, chapters, completed = 0, perDay = 1, days = [], moved = {} } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '')) return null;
  const total = Number(chapters), done = Number(completed), pace = Number(perDay);
  if (!Number.isInteger(total) || total < 1 || !Number.isFinite(done) || done < 0 ||
      !Number.isFinite(pace) || pace <= 0) return null;
  const allowed = new Set((days || []).map(Number));
  if ([...allowed].some(x => !Number.isInteger(x) || x < 1 || x > 7)) return null;
  const remain = Math.max(0, total - done);
  if (!remain) return from;
  const goal = { days: [...allowed], moved };
  let work = 0;
  for (let i = 0, d = from; i < 36525; i++, d = addDays(d, 1)) {
    // Перенесенные в календаре рабочие дни учитываем так же, как в Планере.
    const multiplier = goalMult(goal, d);
    work += pace * multiplier;
    if (work + 1e-9 >= remain) return d;
  }
  return null;
}
// ---- цели ----
// g = { type: 'finish' | 'daily' | 'custom', bookId, title, deadline, days:[1..7], perDay (знаков, для daily), checks:{date:true}, done }
export const GOAL_TYPES = { finish: 'Главы к сроку (по главе в день)', daily: 'Писать N а.л. в день', custom: 'Своя цель' };
const isRegularDay = (g, d) => { const days = (g.days || []).map(Number); return !days.length || days.includes(dowOf(d)); };
// перенесённые дни: g.moved = { 'откуда': 'куда' } — в «откуда» цели нет, в «куда» — норма за оба дня
const isGoalDay = (g, d) => { const mv = g.moved || {}; return d in mv ? false : isRegularDay(g, d) || Object.values(mv).includes(d); };
export const goalMult = (g, d) => { const mv = g.moved || {}; return d in mv ? 0 : (isRegularDay(g, d) ? 1 : 0) + Object.values(mv).filter((x) => x === d).length; };
export const goalDayOn = isGoalDay;
// перенести день цели from → to: что уже было перенесено на from, переезжает вместе с ним; перенос обратно отменяет перенос
export function moveGoalDay(g, from, to) {
  const mv = { ...(g.moved || {}) };
  const incoming = Object.keys(mv).filter((k) => mv[k] === from);
  const back = Object.keys(mv).filter((k) => k === to && mv[k] === from);
  for (const k of back) delete mv[k];
  for (const k of incoming) if (!back.includes(k)) mv[k] = to;
  if (isRegularDay(g, from) && !(from in mv)) { if (mv[to] === from) delete mv[to]; else mv[from] = to; }
  for (const k of Object.keys(mv)) if (k === mv[k]) delete mv[k];
  return mv;
}
// сколько дней цели осталось с today по deadline включительно
export function goalDaysLeft(g, today) {
  if (!g.deadline) return null;
  let n = 0;
  for (let d = today, i = 0; d <= g.deadline && i < 1000; d = addDays(d, 1), i++) n += isGoalDay(g, d) ? Math.max(1, goalMult(g, d)) : 0; // перенесённый день — двойная порция
  return n;
}
export function goalStatus(g, book, today) {
  const r = { active: !g.done && !(g.deadline && g.deadline < today), todayDay: isGoalDay(g, today), daysLeft: goalDaysLeft(g, today), progress: null, needToday: null, doneToday: false, perDay: null, perDayCh: null, left: null, streak: 0 };
  const wt = book ? writtenToday(book, today) : 0;
  if (g.type === 'finish' && book) {
    // «главы к сроку»: глава засчитывается, когда отмечена выложенной или поставлена на таймер (на основной площадке)
    const pf = pubPlatforms(book)[0], pm = pubMap(book);
    const planCh = Number(g.chapters || book.planChapters) || null;
    const marked = Object.values(pm).filter((x) => x[pf]?.date).length;
    // в какой день отмечена: at (когда нажала), иначе дата выкладки (не для таймера и не для «уже выложено раньше»);
    // глава засчитывается один раз — в день самой первой отметки на любой площадке (выход с таймера и повторная отметка — не новая глава)
    const dayOf = (v) => v.at || (v.planned || v.past ? null : v.date);
    const byDay = {};
    for (const x of Object.values(pm)) {
      if (!x[pf]?.date) continue;
      const d = Object.values(x).filter((v) => v?.date).map(dayOf).filter(Boolean).sort()[0];
      if (d) byDay[d] = (byDay[d] || 0) + 1;
    }
    r.unit = 'ch';
    r.perDayCh = (Number(g.perDay) || 1) * Math.max(1, goalMult(g, today));
    r.todayCh = byDay[today] || 0;
    r.left = planCh ? Math.max(0, planCh - marked) : null;
    r.progress = planCh ? Math.min(1, marked / planCh) : null;
    r.needToday = Math.max(0, r.perDayCh - r.todayCh);
    r.doneToday = r.todayCh >= r.perDayCh;
    if (r.left != null && r.daysLeft) r.needPerDay = r.left / r.daysLeft; // сколько нужно в день, чтобы успеть
    for (let d = r.doneToday ? today : addDays(today, -1), i = 0; i < 365; i++, d = addDays(d, -1)) {
      if (g.createdAt && d < g.createdAt.slice(0, 10)) break;
      if (!isGoalDay(g, d)) continue;
      if ((byDay[d] || 0) >= (Number(g.perDay) || 1) * Math.max(1, goalMult(g, d))) r.streak++; else break;
    }
    if (r.left === 0) { r.doneToday = true; r.active = false; r.finished = true; }
  } else if (g.type === 'daily') {
    r.perDay = Number(g.perDay) ? Number(g.perDay) * Math.max(1, goalMult(g, today)) : null;
  }
  if (g.type === 'custom') r.doneToday = !!(g.checks || {})[today];
  else if (g.type === 'daily' && r.perDay) {
    // сегодня: начало дня приходится на прирост, знаки до начала цели не считаем
    r.needToday = Math.max(0, r.perDay - wt);
    r.doneToday = r.doneToday || wt >= r.perDay * 0.95;
    // серия: дни цели подряд, когда норма выполнена (сегодня — если уже выполнена)
    if (book) {
      for (let d = r.doneToday ? today : addDays(today, -1), i = 0; i < 365; i++, d = addDays(d, -1)) {
        if (g.createdAt && d < g.createdAt.slice(0, 10)) break;
        if (!isGoalDay(g, d)) continue;
        const v = dailyWritten(book, d, d, today)[0];
        if (v.known && v.value >= Number(g.perDay) * Math.max(1, goalMult(g, d)) * 0.95) r.streak++; else break;
      }
    }
  }
  if (g.type === 'custom' && g.deadline && g.createdAt) {
    const all = goalDaysLeft({ ...g }, g.createdAt.slice(0, 10)) || 1;
    r.progress = Math.min(1, Object.keys(g.checks || {}).length / all);
  }
  return r;
}

// ---- авторские листы: 1 а.л. = 40 000 знаков с пробелами. Везде показываем объём в а.л., не в знаках ----
export const AL = 40000;
// 7,5 · 0,97 · 12 — без лишних нулей; совсем мало — «< 0,01»
export function alNum(chars) {
  const v = (Number(chars) || 0) / AL;
  if (v > 0 && v < 0.005) return '< 0,01';
  const d = v >= 10 ? 1 : v >= 1 ? 1 : 2;
  return v.toFixed(d).replace(/\.?0+$/, '').replace('.', ',');
}
export const al = (chars) => `${alNum(chars)} а.л.`;
// ввод: «7,5» а.л. → знаки
export const fromAl = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return String(v ?? '').trim() === '' || Number.isNaN(n) ? null : Math.round(n * AL); };

// ---- конкурс: объём в тех единицах, в которых он задан в условиях (x.unit: 'al' — а.л., 'chars' — знаки) ----
const grp = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const contestVol = (x) => (n) => (x?.unit === 'chars' ? `${grp(n)} зн.` : al(n));
// ввод объёма конкурса: в знаках или в а.л.
export const contestIn = (unit, v) => {
  if (unit !== 'chars') return fromAl(v);
  const n = Number(String(v ?? '').replace(/[\s ]/g, '').replace(',', '.'));
  return String(v ?? '').trim() === '' || Number.isNaN(n) ? null : Math.round(n);
};
export const contestOut = (unit, chars) => (chars == null ? '' : unit === 'chars' ? String(chars) : alNum(chars));

// ---- конкурс из текста условий (скопированного со страницы): название, даты, объём, площадка ----
// месяцы полностью и сокращённо, как на Литнете: «31 июл. 2026», «до 30 нояб. 2026», «1 сент.»
const MON_RX = '(?:январ[ья]|янв|феврал[ья]|февр?|марта?|мар|апрел[ья]|апр|ма[йя]|июн[ья]|июн|июл[ья]|июл|августа?|авг|сентябр[ья]|сент?|октябр[ья]|окт|ноябр[ья]|нояб?|декабр[ья]|дек)\\.?(?![а-яё])';
const MON3 = ['янв', 'фев', 'мар', 'апр', 'ма', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const monIdx = (w) => { const x = w.toLowerCase(); return MON3.findIndex((m) => x.startsWith(m)) + 1; };
const pad2 = (n) => String(n).padStart(2, '0');
// Ссылка именно на подачу рукописи/заявки, а не на правила или страницу конкурса.
const contestLinkUrl = (raw) => {
  const val = String(raw || '').trim().replace(/[)\]>.,;!?]+$/g, '');
  if (!/^https?:\/\//i.test(val)) return '';
  try { const url = new URL(val); return url.hostname ? url.href : ''; } catch { return ''; }
};
const submissionLinkFromText = (text, page = '') => {
  const body = String(text || '');
  let best = '', bestScore = 0;
  for (const m of body.matchAll(/https?:\/\/[^\s<>"'«»]+/gi)) {
    const link = contestLinkUrl(m[0]);
    if (!link) continue;
    const u = new URL(link);
    const before = body.slice(Math.max(0, m.index - 190), m.index);
    const line = before.split('\n').pop();
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 90);
    const formHost = /^(forms\.yandex\.ru|forms\.gle|forms\.office\.com|forms\.microsoft\.com|tally\.so|form\.typeform\.com|airtable\.com)$/.test(u.hostname)
      || (u.hostname === 'docs.google.com' && /^\/forms\//.test(u.pathname));
    let score = formHost ? 5 : 0;
    if (/(?:заявк\S*|пода(?:ч|т)\S*|отправ\S*|загруз\S*|прикреп\S*|форм\S*|рукопис\S*|для\s+участи\S*)/i.test(line)) score += 5;
    else if (/(?:заявк\S*|пода(?:ч|т)\S*|отправ\S*|форм\S*)/i.test(before.slice(-100))) score += 3;
    if (/(?:подать|отправить|заявк\S*|форм\S*)/i.test(after)) score += 2;
    if (/\/(?:forms?|apply|submit|entry|zayavk|podach)/i.test(u.pathname)) score += 3;
    if (/(?:страниц\S*\s+конкурс\S*|правил\S*\s+конкурс\S*|политик\S*|согласи\S*|услови\S*\s+конкурс\S*)/i.test(line)) score -= 7;
    if (page && link.replace(/\/$/, '') === contestLinkUrl(page).replace(/\/$/, '')) score -= 7;
    if (score >= 5 && score > bestScore) { best = link; bestScore = score; }
  }
  return best;
};
// Для старых конкурсов извлекаем ссылку прямо из сохранённых условий, без миграции данных.
const knownContestSubmission = (x) => {
  // У Литнета краткая страница конкурса не содержит ссылку на форму, она вынесена в полные правила.
  // «Второе дыхание»: ссылка сверена с официальными правилами конкурса.
  const name = String(x?.name || '').trim().toLowerCase();
  const page = String(x?.url || '');
  if (name === 'второе дыхание' && (String(x?.platform || '').toLowerCase() === 'литнет' || /litnet\.com\/ru\/contests\/vtoroe-dyhanie-c151/i.test(page))) {
    return 'https://forms.yandex.ru/cloud/6a6c97e2493639819da47b88/';
  }
  return '';
};
export const contestSubmissionUrl = (x) => contestLinkUrl(x?.submissionUrl) || submissionLinkFromText(x?.conditions, x?.url) || knownContestSubmission(x);

// Что именно отправлять НА ПОЧТУ — только из указания рядом с адресом, не из общих требований к заявке.
export function contestEmailPurpose(x, email) {
  const source = String(x?.conditions || '');
  const target = String(email || '').trim().toLowerCase();
  const instructions = [];
  for (const m of source.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    if (m[0].toLowerCase() !== target) continue;
    const sentence = source.slice(Math.max(0, m.index - 260), m.index).split(/\r?\n|[.!?]\s+(?=[А-ЯЁ])/).pop() || '';
    // «Рукопись через форму, а синопсис на почту»: к адресу относится вторая часть.
    const before = sentence.split(/[,;]\s*(?:а|но|при этом)\s+|;\s*/i).pop() || '';
    const after = source.slice(m.index + m[0].length, m.index + m[0].length + 140).split(/\r?\n|[.!?]\s+(?=[А-ЯЁ])/)[0] || '';
    const near = (before + ' ' + after).trim();
    // Контакт для вопросов и общий e-mail организатора — не инструкция по подаче материалов.
    if (!/(?:отправ\S*|присл\S*|присыла\S*|направ\S*|высл\S*|прикреп\S*|пода\S*|на\s+(?:электронн\w*\s+)?почт\w*|для\s+отправк\S*|для\s+подач\S*)/i.test(near) && !/^\s*(?:синопсис|рукопис\w*|аннотац\w*)\s*[:—-]\s*$/i.test(before)) continue;
    const kinds = [
      ['синопсис', /синопсис\w*/i],
      ['рукопись', /рукопис\w*/i],
      ['аннотация', /аннотац\w*/i],
      ['текст книги', /(?:полн\w*\s+текст|текст\s+(?:произведени\w*|книг\w*|роман\w*))/i],
      ['первые главы', /перв\w*\s+(?:\d+|одн\w*|дв\w*|тр\w*|четыр\w*|пят\w*)\s+глав\w*/i],
    ];
    const found = kinds.map(([label, re]) => ({ label, at: near.search(re) })).filter((k) => k.at >= 0);
    if (found.some((k) => k.label === 'рукопись')) {
      const i = found.findIndex((k) => k.label === 'текст книги');
      if (i >= 0) found.splice(i, 1);
    }
    if (found.length) instructions.push(found.sort((a, b) => a.at - b.at).map((k) => k.label));
  }
  if (instructions.length) {
    // При повторении адреса конкретная инструкция перед почтой важнее общей фразы.
    const last = instructions[instructions.length - 1];
    return last.map((label, i) => i ? label : label[0].toUpperCase() + label.slice(1)).join(' и ');
  }
  // Старые карточки «Второго дыхания» сохранили краткие условия без пункта про синопсис.
  const isSecondChance = String(x?.name || '').trim().toLowerCase() === 'второе дыхание'
    && (String(x?.platform || '').toLowerCase() === 'литнет' || /litnet\.com\/ru\/contests\/vtoroe-dyhanie-c151/i.test(x?.url || ''));
  if (isSecondChance && target === 'contests@litnet.com') return 'Синопсис';
  return '';
}


// строки страницы конкурса, которые не бывают названием: меню площадки и кнопки
// текст страницы конкурса — без служебных строк загрузки («Title:», «URL Source:», «Markdown Content:»), разметки,
// меню площадки, счётчиков и подвала сайта: от названия конкурса до конца условий
const PAGE_JUNK = /^(жанры и подборки|жанры|конкурсы|блоги|моя библиотека|библиотека|участвовать|участвую|войти|вход|регистрация|поиск|меню|главная|все конкурсы|правила( конкурса)?|работы( участников)?|участники|новости|итоги|авторам|читателям|подписаться|поделиться|\d+|\d+\s+(дн[яей]|день)\s+до\s+конца\s+при[её]ма\s+работ!?|.*cookie.*|©.*)$/i;
const PAGE_FOOT = /^(о проекте|правообладателям|пользовательское соглашение|политика конфиденциальности|служба поддержки|скачать приложение|мы в соцсетях|контакты|реклама на сайте)/i;
// Не включаем дискуссии под конкурсом в условия. На Литнете комментарии часто
// дублируются в HTML (текст карточки + текст ответа) и могут содержать ложные даты,
// жанры и адреса — поэтому обрезаем раздел ЦЕЛИКОМ, а не отдельные реплики.
const CONTEST_DISCUSSION = /^(?:комментарии(?:\s*\(\d+\)|\s+\d+)?|комментариев?\s*:?\s*\d+|обсуждение(?:\s+конкурса)?|оставить\s+комментарий|написать\s+комментарий|авторизуйтесь,?\s*чтобы\s+(?:оставить|оставлять)\s+комментарии?|все\s+ответы|показать\s+все\s+ответы|ответить\s+на\s+комментарий)$/i;
const CONTEST_RULE_ANCHOR = /^(?:срок\s+при[её]ма|условия\s+(?:конкурса|участия)|правила\s+конкурса|размер\s+книги|жанр[ы:]?|принимаются\s+|требовани[яй]|призовой\s+фонд|описание|как\s+участвовать|порядок\s+подачи)/i;
export function contestHasDiscussion(t) {
  const ls = String(t || '').replace(/\r/g, '').split('\n').map(x=>x.trim()).filter(Boolean);
  const rule = ls.findIndex(x=>CONTEST_RULE_ANCHOR.test(x));
  return ls.some((x,i)=>CONTEST_DISCUSSION.test(x) && (rule<0 ? i>=2 : i>rule));
}

export function cleanContestText(t) {
  let s = String(t || '').replace(/\r/g, '');
  const title = /^Title:\s*(.+)$/m.exec(s)?.[1]?.trim() || '';
  s = s.replace(/^(Title|URL Source|Published Time|Warning):.*$/gm, '').replace(/^Markdown Content:\s*$/m, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^#{1,6}\s*/gm, '').replace(/\*\*|__/g, '')
    .replace(/^\s*[*+]\s+/gm, '— ').replace(/^\s*(=+|-{3,})\s*$/gm, '');
  let lines = s.split('\n').map((x) => x.trim()).filter(Boolean);
  // Комментарии — конец содержимого конкурса. Сохраняем всё до него,
  // включая требования, критерии, сроки и ссылки для подачи.
  const rulesAt = lines.findIndex(x => CONTEST_RULE_ANCHOR.test(x));
  const discussionAt = lines.findIndex((x,i) => CONTEST_DISCUSSION.test(x) && (rulesAt<0 ? i>=2 : i>rulesAt));
  if (discussionAt >= 0) lines = lines.slice(0,discussionAt);
  const name = title.replace(/^литературный\s+конкурс:?\s*/i, '').replace(/^конкурс:?\s*/i, '').replace(/\s*[|—-]\s*(литнет|litnet).*$/i, '').trim();
  const i0 = name ? lines.findIndex((x) => x.toLowerCase() === name.toLowerCase()) : -1;
  if (i0 > 0) lines = lines.slice(i0);
  lines = lines.filter((x) => !PAGE_JUNK.test(x));
  // Удаляем соседние дубли, характерные для HTML-версий страниц.
  lines = lines.filter((x,i)=> i===0 || x!==lines[i-1]);
  const fi = lines.findIndex((x) => PAGE_FOOT.test(x));
  if (fi > 3) lines = lines.slice(0, fi);
  if (name && lines[0]?.toLowerCase() !== name.toLowerCase()) lines.unshift(name);
  return lines.join('\n');
}
// условия похожи на «сырую» страницу (служебные строки загрузки, меню) — их стоит почистить
export const rawContestText = (t) => /^(Title|URL Source):|^Markdown Content:/m.test(String(t || ''));
// латиница адреса ↔ кириллица названия: «temnoe-prityazhenie» = «Темное притяжение»
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia' };
const latKey = (s) => String(s).toLowerCase().replace(/[а-яё]/g, (ch) => TR[ch] ?? '').replace(/shch|sch/g, 'sh').replace(/kh/g, 'h').replace(/ts/g, 'c').replace(/yo/g, 'e').replace(/[yj]/g, 'i').replace(/[^a-z0-9]/g, '');
export function nameFromSlug(lines, url) {
  const m = /\/contests?\/([a-z0-9-]+?)(?:-c\d+)?(?:[/?#]|$)/i.exec(String(url || '')); // «…-c154/rules» тоже
  if (!m) return null;
  const slug = latKey(m[1]);
  if (slug.length < 4) return null;
  const hit = lines.filter((x) => x.length <= 90).map((x) => x.replace(/^конкурс\s*/i, '').replace(/^[«"]|[»"]$/g, '').trim()).filter((x) => latKey(x) === slug);
  return hit[0] || null;
}
export const CONTEST_NAV = /^(правила(\s+конкурса)?|литнет|литрес|author\.today|литмаркет|книги|конкурсы|блоги|главная|правила|работы|участники|описание|войти|меню|поиск|участвовать|участвую|принять участие|подать заявку|подать работу|добавить книгу|подписаться|отписаться|поделиться|читать|все конкурсы|\d+)$/i;
export function parseContest(text, url = '', today = new Date().toISOString().slice(0, 10)) {
  const t = String(text || '').replace(/[  ]/g, ' ').replace(/[ \t]+/g, ' ');
  const out = {};
  // площадка — по ссылке или по тексту
  const host = (/^https?:\/\/([^/]+)/i.exec(String(url || '').trim()) || [])[1] || '';
  const pf = /litnet/i.test(host + t) || /литнет/i.test(t) ? 'Литнет' : /author\.today|автор\.тудэй/i.test(host + t) ? 'Author.Today' : /litres|литрес/i.test(host + t) ? 'Литрес' : /litmarket|литмаркет/i.test(host + t) ? 'Литмаркет' : '';
  if (pf) out.platform = pf;
  // название: «…» рядом со словом «конкурс» («конкурс романов «Второе дыхание»»), иначе первые «…», но не название площадки
  const PLAT = /^(литнет|литрес|author\.today|автор\.тудэй|литмаркет|cherry books|time out)$/i;
  const nm = /конкурс[а-яё]*(?:\s+[а-яёa-z-]+){0,3}\s*[«"]([^»"\n]{3,90})[»"]/i.exec(t) || [...t.matchAll(/[«"]([^»"\n]{3,90})[»"]/g)].find((m) => !PLAT.test(m[1].trim()));
  // страница Литнета: «Название / Конкурс на лучший роман… / Срок приема работ» — название стоит над описанием
  const lines = t.split('\n').map((x) => x.trim()).filter(Boolean);
  const NAV = CONTEST_NAV;
  const at = lines.findIndex((x) => /^срок\s+при[её]ма/i.test(x));
  let head = null;
  // над «Сроком приёма» бывают кнопки («Участвовать», «Подать заявку») и подзаголовок «Конкурс на…» — пропускаем их
  // и строки-фразы («2 победителя получат: …») — у названия нет двоеточия и оно не начинается с цифры
  const notName = (x) => NAV.test(x) || /^конкурс\s/i.test(x) || /:/.test(x) || /^\d/.test(x) || x.length > 70;
  if (at > 0) { let k = at - 1; while (k > 0 && at - k <= 6 && notName(lines[k])) k--; if (!notName(lines[k])) head = lines[k]; }
  // самое надёжное — адрес страницы: у Литнета в нём название латиницей («temnoe-prityazhenie-c200»)
  const byUrl = nameFromSlug(lines, url);
  if (byUrl) out.name = byUrl;
  else if (head) out.name = head.replace(/^конкурс\s*/i, '').replace(/^[«"]|[»"]$/g, '').trim();
  else if (nm) out.name = nm[1].trim();
  else { const first = lines.find((x) => x.length <= 100 && !/^правила/i.test(x) && !NAV.test(x)); if (first) out.name = first.replace(/^конкурс\s*/i, '').trim(); }
  // даты: «1 октября [2026]» и «01.10.2026»
  const yearHint = Number((/\b(20\d\d)\b/.exec(t) || [])[1]) || Number(today.slice(0, 4));
  const dates = [];
  const fix = (d, m, y) => { let yy = y ? Number(String(y).length === 2 ? '20' + y : y) : yearHint; let iso = `${yy}-${pad2(m)}-${pad2(d)}`; if (!y && iso < today && today.slice(0, 4) == yy && Number(today.slice(5, 7)) - m > 6) iso = `${yy + 1}-${pad2(m)}-${pad2(d)}`; return iso; };
  for (const m of t.matchAll(new RegExp(`(\\d{1,2})\\s+(${MON_RX})(?:\\s*(\\d{4}))?`, 'gi'))) dates.push({ i: m.index, end: m.index + m[0].length, iso: fix(+m[1], monIdx(m[2]), m[3]) });
  for (const m of t.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g)) dates.push({ i: m.index, end: m.index + m[0].length, iso: fix(+m[1], +m[2], m[3]) });
  dates.sort((a, b) => a.i - b.i);
  const before = (d, n = 45) => t.slice(Math.max(0, d.i - n), d.i).toLowerCase();
  // итоги / оглашение результатов — отдельно, это не срок подачи
  const RES = /(оглашени|итог|результат|победител|объявлени)[^\n]{0,25}\n?[^\n]{0,10}$/i;
  const resD = dates.find((d) => RES.test(before(d, 50)));
  if (resD) out.results = resD.iso;
  const pool = dates.filter((d) => d !== resD);
  // диапазон: «с 1 октября по 30 ноября», «31.07.2026 - 31.10.2026» — срок приёма работ
  for (let k = 0; k + 1 < pool.length; k++) {
    const gap = t.slice(pool[k].end, pool[k + 1].i);
    if (/^\s*(?:по|до|—|–|-)\s*$/i.test(gap)) { out.start = pool[k].iso; out.end = pool[k + 1].iso; break; }
  }
  if (!out.end) { const e = pool.find((d) => /(при[её]м[^.]{0,40}(до|по)|окончани|заверш|дедлайн|последн|до|по)\s*$/i.test(before(d))); if (e) out.end = e.iso; }
  if (!out.start) { const st = pool.find((d) => /(старт|начал|открыт|с)\s*$/i.test(before(d)) && d.iso !== out.end); if (st) out.start = st.iso; }
  if (!out.end && pool.length) out.end = pool[pool.length - 1].iso;
  if (out.start && out.end && out.start > out.end) [out.start, out.end] = [out.end, out.start];
  // итоги не раньше конца приёма: «с 10 января по 10 марта, итоги 10 апреля» — всё в одном году
  const plusYear = (d) => `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`;
  if (out.results && out.end && out.results < out.end && plusYear(out.results) >= out.end) out.results = plusYear(out.results);
  // жанры: строка после «Жанры» / «Жанр:»
  const gm = /жанр[а-яё]*\s*[:—-]?\s*\n?\s*([^\n]{2,120})/i.exec(t);
  if (gm) out.genres = gm[1].split(/\.\s+(?=[А-ЯЁA-Z])/)[0].trim().replace(/[.;]$/, ''); // до конца предложения
  // куда отправлять: email-адреса из условий
  const emails = [...new Set((t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((e) => e.replace(/[.,;]+$/, '').toLowerCase()))];
  if (emails.length) out.emails = emails;
  const submissionUrl = submissionLinkFromText(t, url);
  if (submissionUrl) out.submissionUrl = submissionUrl;
  // объём: «от 6 до 12 а.л.», «не менее 200 000 знаков», «до 15 авторских листов», «от 120 тыс. знаков».
  // Правила выкладки («глава — от 10 000 знаков», «не реже… по 30 000 знаков в неделю») — не объём книги, их пропускаем.
  // Если минимумов два («на момент подачи — от 30 000», «к окончанию приёма — от 100 000»), главный — к окончанию.
  const NUM = '(\\d[\\d ]*(?:[.,]\\d+)?)\\s*(тыс\\.?|тысяч\\S*)?';
  const UNIT = '(а\\.?\\s?л\\.?|авторск\\S*\\s+лист\\S*|знак\\S*|зн\\.|символ\\S*)';
  const num = (v, k) => { const n = Number(String(v).replace(/ /g, '').replace(',', '.')); return k ? n * 1000 : n; };
  const isAl = (u) => /^а|авторск/i.test(u);
  const SKIP_BEFORE = /(глав[аеыу]?|прод[аыу]?|обновлени\S*|выкладк\S*|выкладыва\S*|отрыв\S*|фрагмент\S*|комментари\S*|рецензи\S*|аннотаци\S*|синопсис\S*|отзыв\S*)[^.;\n]{0,40}$/i;
  const SKIP_AFTER = /^[^.;\n]{0,25}(в\s+(день|неделю|месяц|сутки)|ежедневн|еженедельн|кажд|за\s+раз|в\s+одной\s+глав)/i;
  const FINAL = /(к\s+(окончани|концу|завершени|финалу|дате)|на\s+момент\s+(окончани|завершени|подведени)|по\s+окончани|до\s+конца\s+при[её]ма|к\s+подведени)/i;
  const START = /(на\s+момент\s+(подачи|заявки|старта|регистрац)|при\s+подаче|для\s+подачи|на\s+старте|для\s+(участия|заявки)|в\s+момент\s+подачи)/i;
  const MAXW = /(не\s+более|не\s+больше|максимум|максимальн\S*(\s+объ[её]м\S*)?|не\s+должен\s+превышать|не\s+превыша\S*)[\s:—-]*$/i;
  const MINW = /(не\s+менее|не\s+меньше|минимум|минимальн\S*(\s+объ[её]м\S*)?|от)[\s:—-]*$/i;
  const found = [];
  for (const m of t.matchAll(new RegExp(`${NUM}\\s*${UNIT}`, 'gi'))) {
    const pre = t.slice(Math.max(0, m.index - 140), m.index), post = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const clause = pre.split(/[.;!?\n]/).pop() + m[0], sent = (() => { const ls = pre.split('\n'), cur = ls.pop().split(/[.;!?](?=\s|$)/).pop(), prev = (ls.pop() || '').trim(); return ((cur.trim() === '' || /^\s*(от|до|не)/i.test(cur)) && prev && prev.length < 40 ? prev + ': ' : '') + (cur + m[0] + post.split(/[.;!?\n]/)[0]).trim(); })();
    if (SKIP_BEFORE.test(clause.slice(0, -m[0].length)) && !/объ[её]м\S*\s+(книги|произведени|романа|текста|работы)/i.test(clause)) continue;
    if (SKIP_AFTER.test(post)) continue;
    const v = num(m[1], m[2]), unit = isAl(m[3]) ? 'al' : 'chars', near = pre.slice(-30);
    // «от 30 000 до 100 000 знаков» — первое число без единиц
    const rg = new RegExp(`от\\s+${NUM}\\s*(?:${UNIT}\\s*)?(?:и\\s+)?до\\s*$`, 'i').exec(pre);
    if (rg) { found.push({ kind: 'min', v: num(rg[1], rg[2]), unit, when: FINAL.test(clause) ? 'final' : START.test(clause) ? 'start' : '', sent }); found.push({ kind: 'max', v, unit, sent }); continue; }
    if (MAXW.test(near) || /(объ[её]м|размер)\S*[^.\n]{0,30}\sдо\s*$/i.test(near) || /^\s*(и\s+)?не\s+более/i.test(post) || /^\s*максимум/i.test(post)) { found.push({ kind: 'max', v, unit, sent }); continue; }
    if (MINW.test(near) || /^\s*(и\s+)?(более|больше)/i.test(post) || /^\s*минимум/i.test(post) || /(объ[её]м|размер)\S*[^.\n]{0,40}$/i.test(near)) found.push({ kind: 'min', v, unit, when: FINAL.test(clause) ? 'final' : START.test(clause) ? 'start' : '', sent });
  }
  const mins = found.filter((f) => f.kind === 'min'), maxs = found.filter((f) => f.kind === 'max');
  const minF = mins.find((f) => f.when === 'final') || mins.find((f) => !f.when) || mins.find((f) => f.when === 'start');
  const minS = mins.find((f) => f.when === 'start' && f !== minF);
  const maxF = maxs[0];
  const base = minF || maxF;
  if (base) {
    const unit = base.unit, toChars = (f) => Math.round(f.unit === 'al' ? f.v * AL : f.v);
    out.unit = unit;
    if (minF) out.minChars = toChars(minF);
    if (maxF && (!minF || toChars(maxF) > toChars(minF))) out.maxChars = toChars(maxF);
    if (minS && minF && toChars(minS) < toChars(minF)) out.startChars = toChars(minS);
    out.volNote = [...new Set([minF, maxF, minS].filter(Boolean).map((f) => f.sent.replace(/\s+/g, ' ').slice(0, 160)))].join(' … ');
  }
  // только новые книги (в процессе): «принимаются новые произведения», «первая глава — не ранее 31 июля», «в процессе написания»
  const NEW = /((законченн|завершённ|завершенн)\S*\s+(произведени|книг|роман|текст)|принима\S*\s+(только\s+)?нов\S*|нов(ые|ое|ых|ая)\s+(произведени|книг|роман|истори|текст)|в\s+процессе\s+(написания|выкладки)|начат\S*\s+(не\s+ранее|после)|перв\S*\s+глав\S*[^.\n]{0,60}(не\s+ранее|после|с\s+\d)|не\s+ранее[^.\n]{0,30}(публикац|выкладк|начал))/i.exec(t);
  if (NEW) {
    out.newOnly = true;
    const since = dates.find((d) => d.i >= NEW.index - 10 && d.i <= NEW.index + NEW[0].length + 60);
    if (since && /не\s+ранее|после|с\s+\d/i.test(t.slice(NEW.index, since.end))) out.newSince = since.iso;
  }
  // как назвать файл: «Файл назвать: ВторойШанс_Фамилия_Название»
  const fn = /(?:назов\S*\s+файл\S*|назв\S*\s+файл\S*|имя\s+файла|файл\S*[^.\n]{0,40}?(?:назва\S*|назов\S*|именова\S*|называ\S*)|переименуйте\S*[^.\n]{0,20})[^.\n]{0,60}?[:—–-]?\s*[«"“]?([A-Za-zА-Яа-яЁё0-9]+(?:[_ ]?[-_][_ ]?[A-Za-zА-Яа-яЁё0-9]+){1,6})/i.exec(t);
  if (fn) out.fileTpl = fn[1].replace(/\s*_\s*/g, '_');
  // «первые 3 главы», «первые пять глав» — что отправить
  const W = { одн: 1, перв: 1, дв: 2, тр: 3, четыр: 4, пят: 5, шест: 6, сем: 7, восем: 8, девят: 9, десят: 10 };
  const fc = /перв\S*\s+(\d{1,2}|[а-яё]+)\s+глав/i.exec(t);
  if (fc) { const n = /^\d/.test(fc[1]) ? Number(fc[1]) : Object.entries(W).find(([k]) => fc[1].toLowerCase().startsWith(k))?.[1]; if (n) out.chapters = n; }
  // формат файла
  const fmts = ['docx', 'doc', 'rtf', 'pdf', 'fb2', 'txt'].filter((f) => new RegExp(`(^|[^a-z])\\.?${f}([^a-z]|$)`, 'i').test(t));
  if (fmts.length) out.formats = fmts;
  return out;
}

// книги конкурса: можно несколько (раньше была одна — bookId)
export const contestBookIds = (x) => (Array.isArray(x?.bookIds) ? x.bookIds : x?.bookId ? [x.bookId] : []);
// какие книги уже отправлены на конкурс: { bookId: дата }; старое «отправлено» на весь конкурс — все книги
export const contestSent = (x) => (x?.sentBooks ? x.sentBooks : x?.status === 'sent' ? Object.fromEntries(contestBookIds(x).map((id) => [id, x.sentAt || ''])) : {});
export const contestUnsent = (x) => contestBookIds(x).filter((id) => !(id in contestSent(x)));
// после конкурса: чем закончилось для каждой поданной книги
export const OUTCOMES = { win: 'Победа', short: 'Шорт-лист', no: 'Не прошла' };
// где конкурс сейчас: open — идёт приём; wait — приём закрыт, ждём итоги; results — итоги пора отметить;
// past — всё отмечено (или ничего не подавала) — в архив
export function contestPhase(x, today) {
  if (x.status === 'done') return 'past';
  if (!x.end || x.end >= today) return 'open';
  const sent = Object.keys(contestSent(x)), out = x.outcome || {};
  if (!sent.length || sent.every((id) => out[id])) return 'past';
  return x.results && x.results >= today ? 'wait' : 'results';
}
// знаки книги для конкурса — только текст: без «От автора», аннотации и синопсиса
export function contestChars(b) {
  const tabs = (b?.tabs || []).filter((t) => t.counted !== false && isBookTab(t.title) && !/^\s*от автора/i.test(t.title));
  return tabs.length ? tabs.reduce((a, t) => a + (t.chars || 0), 0) : null;
}
// имя файла по правилам конкурса: «ВторойШанс_Фамилия_Название» → «ВторойШанс_Фрейтаг_Звериная_тропа_для_двоих»
export function contestFileName(x, b, kind, author = '') {
  const tpl = String(x?.fileTpl || '').trim();
  if (!tpl) return null;
  const words = (v) => String(v || '').replace(/[\\/:*?"<>|«»„“”.,!?;]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const aw = words(author), title = words(String(b?.title || '').split(/[.!?]\s/)[0]);
  const KIND = kind === 'synopsis' ? 'Синопсис' : 'Текст';
  let hasKind = false;
  const parts = tpl.split(/[_-]+/).map((tk) => {
    const k = tk.toLowerCase();
    if (/^фамили/.test(k)) return aw.at(-1) || tk;
    if (/^(фио|автор|псевдоним)/.test(k)) return aw.join('_') || tk;
    if (/^им[яи]$/.test(k)) return aw[0] || tk;
    if (/^назв|^книг|^произвед|^роман/.test(k)) return title.join('_') || tk;
    if (/^(синопсис|текст|рукопис|работ)/.test(k)) { hasKind = true; return KIND; }
    return tk;
  });
  if (!hasKind && kind === 'synopsis') parts.push(KIND);
  return parts.join('_').replace(/ё/g, 'е').replace(/Ё/g, 'Е'); // в именах файлов — без «ё»
}
// подходит ли книга под условия конкурса по объёму: { ok, text } — в единицах конкурса
export function contestFit(x, b, today) {
  const s = contestStatus(x, b, today), v = contestVol(x), chars = contestChars(b) ?? s.chars ?? b?.chars ?? 0;
  const min = Number(x.minChars) || 0, max = Number(x.maxChars) || 0;
  // книга пишется на конкурс: пока пишу — «участвую», подаётся только законченная (статус «Завершена»);
  // объём «от» — минимум; начатая раньше даты из условий — не подходит
  if (x.newOnly) {
    if (x.newSince && b?.publishStart && b.publishStart < x.newSince) return { ok: false, out: true, chars, text: `выкладка начата раньше ${x.newSince.slice(8, 10)}.${x.newSince.slice(5, 7)} — по условиям не подходит` };
    if (min && chars < min) return { ok: false, chars, need: min - chars, writing: true, text: `участвую · до минимума ещё ${v(min - chars)} (${v(chars)} из ${v(min)})${s.perDay ? ` · ~${v(s.perDay)} в день` : ''}` };
    if (b?.status !== 'done') return { ok: null, chars, writing: true, text: `участвую · ${min ? `${v(chars)} — минимум есть, ` : ''}подать можно, когда книга будет завершена` };
    return { ok: true, ready: true, chars, text: `книга завершена — можно подавать${min ? ` · ${v(chars)}` : ''}` };
  }
  if (!min && !max) return { ok: null, chars, text: `${v(chars)} · условий по объёму нет` };
  if (max && chars > max) return { ok: false, chars, text: `${v(chars)} — больше максимума (${v(max)})` };
  if (min && chars < min) return { ok: false, chars, need: min - chars, text: `${v(chars)} из ${v(min)} — не хватает ${v(min - chars)}${s.perDay ? ` (~${v(s.perDay)} в день)` : ''}` };
  return { ok: true, chars, text: `${v(chars)} — подходит по объёму` };
}

// ---- календарь конкурсов: из вставленного списка (например, пост «Календарь конкурсов Литнета») — много конкурсов сразу ----
// Каждый абзац (или строка с «Названием») — отдельный конкурс; если точных дат нет, а есть месяц — ставим весь месяц, примерно.
const MON_FULL = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
export function parseContestList(text, today = new Date().toISOString().slice(0, 10)) {
  const src = String(text || '').replace(/\r/g, '').trim();
  if (!src) return [];
  let chunks = src.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  if (chunks.length < 2) {
    // без пустых строк: новый конкурс — строка с «кавычками» или с маркером списка
    chunks = [];
    for (const line of src.split('\n')) {
      if (!chunks.length || /^\s*([-–—•*]|\d+[.)])\s+|[«"]/.test(line)) chunks.push(line); else chunks[chunks.length - 1] += '\n' + line;
    }
  }
  const out = [], seen = new Set();
  for (const ch of chunks) {
    const r = parseContest(ch, '', today);
    if (!r.name || r.name.length > 80) continue;
    if (!r.end && !r.start) {
      const m = new RegExp(`(${MON_FULL.join('|')})[а-яё]*(?:\\s+(20\\d\\d))?`, 'i').exec(ch);
      if (!m) continue;
      const mi = MON_FULL.findIndex((x) => new RegExp('^' + x, 'i').test(m[1])) + 1;
      let y = Number(m[2]) || Number(today.slice(0, 4));
      if (!m[2] && `${y}-${String(mi).padStart(2, '0')}` < today.slice(0, 7)) y++;
      const mm = String(mi).padStart(2, '0');
      r.start = `${y}-${mm}-01`; r.end = `${y}-${mm}-${String(new Date(Date.UTC(y, mi, 0)).getUTCDate()).padStart(2, '0')}`; r.approx = true;
    }
    const key = r.name.toLowerCase().replace(/[^а-яёa-z0-9]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...r, conditions: ch });
  }
  return out;
}
