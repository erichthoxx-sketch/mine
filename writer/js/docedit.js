// Редактор главы: вкладка Google Документа ⇄ абзацы со стилями. Чистые функции — без DOM и сети.
// Абзац: { st: { n: namedStyleType, a: alignment, fi: отступ первой строки (pt), il: отступ слева (pt), sa/sb: интервал до/после (pt), ls: межстрочный (%) },
//          runs: [{ t, b, i, u, s, f: шрифт, z: размер (pt), c: цвет текста «#rrggbb» }] }

// найти вкладку по названию (или id) — вкладки бывают вложенными
export function findTab(doc, key) {
  let hit = null;
  const walk = (list) => { for (const t of list || []) { if (hit) return; const p = t.tabProperties || {}; if (p.tabId === key || p.title === key) { hit = t; return; } walk(t.childTabs); } };
  walk(doc.tabs);
  return hit;
}

const pt = (d) => (d && typeof d.magnitude === 'number' ? d.magnitude : undefined);
function paraSt(ps = {}) {
  const st = {};
  if (ps.namedStyleType && ps.namedStyleType !== 'NORMAL_TEXT') st.n = ps.namedStyleType;
  if (ps.alignment && ps.alignment !== 'START') st.a = ps.alignment;
  if (pt(ps.indentFirstLine) != null) st.fi = pt(ps.indentFirstLine);
  if (pt(ps.indentStart) != null) st.il = pt(ps.indentStart);
  if (pt(ps.spaceAbove) != null) st.sa = pt(ps.spaceAbove);
  if (pt(ps.spaceBelow) != null) st.sb = pt(ps.spaceBelow);
  if (typeof ps.lineSpacing === 'number') st.ls = ps.lineSpacing;
  return st;
}
// цвет текста Docs API {red, green, blue: 0…1} ⇄ «#0b6b4f»; чёрный — как «без цвета»
const hex2 = (v) => Math.round((Number(v) || 0) * 255).toString(16).padStart(2, '0');
export const colorOf = (fc) => { const c = fc?.color?.rgbColor; if (!c) return ''; const h = '#' + hex2(c.red) + hex2(c.green) + hex2(c.blue); return h === '#000000' ? '' : h; };
export const rgbOf = (h) => { const n = parseInt(String(h).slice(1), 16); return { red: ((n >> 16) & 255) / 255, green: ((n >> 8) & 255) / 255, blue: (n & 255) / 255 }; };
function runOf(t, ts = {}) {
  const r = { t, b: !!ts.bold, i: !!ts.italic, u: !!ts.underline, s: !!ts.strikethrough };
  const c = colorOf(ts.foregroundColor); if (c) r.c = c;
  if (ts.weightedFontFamily?.fontFamily) r.f = ts.weightedFontFamily.fontFamily;
  if (pt(ts.fontSize) != null) r.z = pt(ts.fontSize);
  return r;
}
const sameRun = (a, b) => a.b === b.b && a.i === b.i && a.u === b.u && a.s === b.s && a.f === b.f && a.z === b.z && a.c === b.c;
const mergeRuns = (runs) => runs.reduce((acc, r) => { const l = acc[acc.length - 1]; if (l && sameRun(l, r)) l.t += r.t; else acc.push({ ...r }); return acc; }, []);

// содержимое вкладки → абзацы; таблицы — по ячейкам абзацами
export function contentToBlocks(content) {
  const out = [];
  const para = (p) => {
    const st = paraSt(p.paragraphStyle);
    let runs = [];
    for (const el of p.elements || []) {
      const tr = el.textRun;
      if (!tr || !tr.content) continue;
      const parts = tr.content.split('\n');
      parts.forEach((piece, k) => {
        if (k > 0) { out.push({ st, runs: mergeRuns(runs) }); runs = []; }
        if (piece) runs.push(runOf(piece.replace(/\u000b/g, '\n'), tr.textStyle));
      });
    }
    if (runs.length) out.push({ st, runs: mergeRuns(runs) });
  };
  for (const el of content || []) {
    if (el.paragraph) para(el.paragraph);
    else if (el.table) for (const row of el.table.tableRows || []) for (const cell of row.tableCells || []) out.push(...contentToBlocks(cell.content));
  }
  return out;
}
// стили документа по умолчанию (обычный текст, заголовки): для показа как в Документе
export function namedStylesOf(tab) {
  const out = {};
  for (const s of tab?.documentTab?.namedStyles?.styles || []) out[s.namedStyleType] = { st: paraSt({ ...s.paragraphStyle, namedStyleType: undefined }), run: runOf('', s.textStyle) };
  return out;
}
export const blocksText = (blocks) => blocks.map((p) => p.runs.map((r) => r.t).join('')).join('\n');
export const contentEnd = (content) => (content && content.length ? content[content.length - 1].endIndex : 2);
// статистика: знаки с пробелами (без переводов строк), слова
export function textStats(blocks) {
  const txt = blocks.map((p) => p.runs.map((r) => r.t).join('')).join(' ');
  return { chars: blocks.reduce((a, p) => a + p.runs.reduce((x, r) => x + r.t.replace(/\n/g, '').length, 0), 0), words: (txt.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length };
}

// запросы batchUpdate: заменить содержимое вкладки и вернуть оформление абзацев и текста
export function saveRequests(blocks, tabId, endIndex) {
  const req = [];
  const T = tabId ? { tabId } : {};
  const rng = (s, e) => ({ startIndex: s, endIndex: e, ...T });
  if (endIndex - 1 > 1) req.push({ deleteContentRange: { range: rng(1, endIndex - 1) } });
  const text = blocksText(blocks);
  if (!text) return req;
  req.push({ insertText: { location: { index: 1, ...T }, text } });
  const end = 1 + text.length;
  // текст: сначала всё «как в стиле абзаца», потом — свои отличия кусков
  req.push({ updateTextStyle: { range: rng(1, end), textStyle: {}, fields: 'bold,italic,underline,strikethrough,fontSize,weightedFontFamily,foregroundColor' } });
  // абзацы: стиль, выравнивание, отступы, интервалы — подряд идущие одинаковые одним запросом
  const PF = 'namedStyleType,alignment,indentFirstLine,indentStart,spaceAbove,spaceBelow,lineSpacing';
  const psOf = (st = {}) => {
    const ps = { namedStyleType: st.n || 'NORMAL_TEXT' };
    if (st.a) ps.alignment = st.a;
    const m = (v) => ({ magnitude: v, unit: 'PT' });
    if (st.fi != null) ps.indentFirstLine = m(st.fi);
    if (st.il != null) ps.indentStart = m(st.il);
    if (st.sa != null) ps.spaceAbove = m(st.sa);
    if (st.sb != null) ps.spaceBelow = m(st.sb);
    if (st.ls != null) ps.lineSpacing = st.ls;
    return ps;
  };
  let pos = 1, groupStart = 1, groupKey = null, groupPs = null;
  // диапазон абзацев [groupStart, to): хотя бы один знак, но не дальше конца вкладки (end — её последний перевод строки)
  const flush = (to) => { if (groupPs) req.push({ updateParagraphStyle: { range: rng(groupStart, Math.min(end + 1, Math.max(to, groupStart + 1))), paragraphStyle: groupPs, fields: PF } }); };
  const runReq = [];
  blocks.forEach((p, n) => {
    const start = pos;
    for (const r of p.runs) {
      const s = pos, e = pos + r.t.length, ts = {}, f = [];
      if (r.b) { ts.bold = true; f.push('bold'); }
      if (r.i) { ts.italic = true; f.push('italic'); }
      if (r.u) { ts.underline = true; f.push('underline'); }
      if (r.s) { ts.strikethrough = true; f.push('strikethrough'); }
      if (r.f) { ts.weightedFontFamily = { fontFamily: r.f }; f.push('weightedFontFamily'); }
      if (r.z) { ts.fontSize = { magnitude: r.z, unit: 'PT' }; f.push('fontSize'); }
      if (r.c) { ts.foregroundColor = { color: { rgbColor: rgbOf(r.c) } }; f.push('foregroundColor'); }
      if (f.length && e > s) runReq.push({ updateTextStyle: { range: rng(s, e), textStyle: ts, fields: f.join(',') } });
      pos = e;
    }
    const ps = psOf(p.st), key = JSON.stringify(ps);
    if (key !== groupKey) { if (groupKey !== null) flush(start); groupStart = start; groupKey = key; groupPs = ps; }
    if (n < blocks.length - 1) pos += 1;
    else flush(end);
  });
  return [...req, ...runReq];
}

// новая глава: следующий номер после последней «Глава N» и место — сразу за ней (в той же группе вкладок)
export function nextChapterTab(doc) {
  let n = 0, at = null;
  const walk = (list, parentTabId) => (list || []).forEach((t, k) => {
    const ti = t.tabProperties?.title || '', m = /^\s*глава\s+(\d+)/i.exec(ti);
    if (m && +m[1] >= n) { n = +m[1]; at = { index: k + 1, parentTabId }; }
    else if (!at && /^\s*пролог/i.test(ti)) at = { index: k + 1, parentTabId };
    walk(t.childTabs, t.tabProperties?.tabId);
  });
  walk(doc.tabs);
  return { title: `Глава ${n + 1}`, index: at ? at.index : (doc.tabs || []).length, ...(at?.parentTabId ? { parentTabId: at.parentTabId } : {}) };
}

// A chosen future chapter may be earlier than an already existing chapter; keep siblings in order.
export function chapterTabPlacement(doc, title) {
  const m=/^\s*глава\s+(\d+)(?!\d|[.,]\d)(?=$|[\s.:,;!?—–-])/i.exec(title||'');
  if(!m)return nextChapterTab(doc);
  const target=Number(m[1]);let before=null;
  const walk=(list,parentTabId)=> (list||[]).forEach((t,index)=>{
    const x=/^\s*глава\s+(\d+)(?!\d|[.,]\d)(?=$|[\s.:,;!?—–-])/i.exec(t.tabProperties?.title||'');
    if(x&&Number(x[1])>target&&(!before||Number(x[1])<before.n))before={n:Number(x[1]),index,parentTabId};
    walk(t.childTabs,t.tabProperties?.tabId);
  });
  walk(doc.tabs);
  if(!before)return nextChapterTab(doc);
  return {title,index:before.index,...(before.parentTabId?{parentTabId:before.parentTabId}:{})};
}

// строка — название главы («Глава 3.», «Пролог», «Глава пятая. Утро»)
export const isChapterTitle = (t) => { const v = String(t || '').trim(); return v.length > 0 && v.length <= 80 && /^(пролог|эпилог|глава|часть)(?=[\s.,:;!?\d]|$)/i.test(v); };

// Названия глав — единообразные: «Пролог», «Эпилог», «Глава 7» — без точек, без капса; подзаголовок (если есть) —
// второй строкой, тоже без точки в конце. «ГЛАВА 11.» → «Глава 11»; «Глава 1. «С папой…»» → «Глава 1» + «С папой…».
export function normTitle(text) {
  const v = String(text || '').replace(/[\u000b\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(пролог|эпилог|глава)(?:\s*([0-9]+|[а-яё-]+))?\s*[.:—–-]?\s*(.*)$/i.exec(v);
  if (!m) return v.replace(/[.\s]+$/, '');
  const word = m[1].toLowerCase(), num = m[2] && word === 'глава' ? m[2].toLowerCase() : '';
  // «Глава пятая» — номер словом тоже часть заголовка; у «Пролога» второе слово — уже подзаголовок
  const restRaw = (m[2] && word !== 'глава' ? `${m[2]} ${m[3]}` : m[3]).trim();
  const head = word[0].toUpperCase() + word.slice(1) + (num ? ' ' + num : '');
  const rest = restRaw.replace(/^[.:—–-]+\s*/, '').replace(/[.\s]+$/, '');
  return rest ? `${head}\n${rest[0].toUpperCase()}${rest.slice(1)}` : head;
}

// Названия глав в самом Документе — одинаковые: текст по normTitle, «Заголовок 1», по центру, без отступов,
// шрифт как у основного текста, 14 пт, жирный; перед названием пустых строк нет, после — ровно TITLE_GAP пт до текста
// (пустые строки между названием и текстом убираются). Уже такие главы — пропускаем.
export const TITLE_PT = 14, TITLE_GAP = 18;
export function titleRequests(doc) {
  const out = [], bookTab = (t) => /^\s*(пролог|глава|эпилог)/i.test(t || '');
  const plain = (t) => String(t || '').trim().replace(/[.\s]+$/, '').toLowerCase();
  const txt = (e) => (e.paragraph.elements || []).map((x) => x.textRun?.content || '').join('').replace(/\n$/, '');
  const PT = (n) => ({ magnitude: n, unit: 'PT' });
  const walk = (list) => {
    for (const tab of list || []) {
      const title = tab.tabProperties?.title || '', tid = tab.tabProperties?.tabId ? { tabId: tab.tabProperties.tabId } : {};
      walk(tab.childTabs);
      if (!bookTab(title)) continue;
      const content = tab.documentTab?.body?.content || [], paras = content.filter((e) => e.paragraph);
      const k = paras.findIndex((e) => txt(e).trim());
      if (k < 0) continue;
      const el = paras[k], text = txt(el);
      const font = tab.documentTab?.namedStyles?.styles?.find((x) => x.namedStyleType === 'NORMAL_TEXT')?.textStyle?.weightedFontFamily;
      const isTitle = isChapterTitle(text.replace(/\u000b/g, ' ')) || plain(text) === plain(title);
      const want = normTitle(isTitle ? text : title).replace(/\n/g, '\u000b'); // вторая строка — мягкий перенос в том же абзаце
      const body = isTitle ? paras.slice(k + 1).find((e) => txt(e).trim()) : el;
      // только пустые абзацы между двумя точками (таблицы и картинки не трогаем)
      const onlyEmpty = (a, b) => content.every((e) => e.endIndex <= a || e.startIndex >= b || (e.paragraph && !txt(e).trim() && !(e.paragraph.elements || []).some((x) => x.inlineObjectElement)));
      const leadFrom = paras[0].startIndex, lead = el.startIndex > leadFrom && onlyEmpty(leadFrom, el.startIndex);
      const gap = isTitle && body && body.startIndex > el.endIndex && onlyEmpty(el.endIndex, body.startIndex);
      const ps = el.paragraph.paragraphStyle || {}, bps = body?.paragraph.paragraphStyle || {};
      const styled = isTitle && text === want && !lead && !gap && ps.namedStyleType === 'HEADING_1' && ps.alignment === 'CENTER' && !pt(ps.indentFirstLine) && !pt(ps.indentStart)
        && !pt(ps.spaceAbove) && pt(ps.spaceBelow) === TITLE_GAP && !pt(bps.spaceAbove)
        && (el.paragraph.elements || []).filter((x) => x.textRun?.content.trim()).every((x) => { const ts = x.textRun.textStyle || {}; return ts.bold === true && !ts.italic && !ts.underline && pt(ts.fontSize) === TITLE_PT && (!font || !ts.weightedFontFamily?.fontFamily || ts.weightedFontFamily.fontFamily === font.fontFamily); });
      if (styled) continue;
      // правки — снизу вверх, чтобы номера знаков выше не сдвигались
      if (gap) out.push({ deleteContentRange: { range: { startIndex: el.endIndex, endIndex: body.startIndex, ...tid } } });
      if (body) { const b0 = isTitle ? el.endIndex : body.startIndex; out.push({ updateParagraphStyle: { range: { startIndex: b0, endIndex: b0 + 1, ...tid }, paragraphStyle: { spaceAbove: PT(0) }, fields: 'spaceAbove' } }); }
      if (lead) out.push({ deleteContentRange: { range: { startIndex: leadFrom, endIndex: el.startIndex, ...tid } } });
      const s0 = lead ? leadFrom : el.startIndex;
      if (isTitle && text !== want) out.push({ deleteContentRange: { range: { startIndex: s0, endIndex: s0 + (el.endIndex - 1 - el.startIndex), ...tid } } }, { insertText: { location: { index: s0, ...tid }, text: want } });
      if (!isTitle) out.push({ insertText: { location: { index: s0, ...tid }, text: want + '\n' } }); // названия не было — ставим сверху
      out.push(
        { updateParagraphStyle: { range: { startIndex: s0, endIndex: s0 + want.length + 1, ...tid }, paragraphStyle: { namedStyleType: 'HEADING_1', alignment: 'CENTER', indentFirstLine: PT(0), indentStart: PT(0), spaceAbove: PT(0), spaceBelow: PT(TITLE_GAP) }, fields: 'namedStyleType,alignment,indentFirstLine,indentStart,spaceAbove,spaceBelow' } },
        { updateTextStyle: { range: { startIndex: s0, endIndex: s0 + want.length, ...tid }, textStyle: { bold: true, italic: false, underline: false, fontSize: PT(TITLE_PT), ...(font ? { weightedFontFamily: font } : {}) }, fields: 'bold,italic,underline,fontSize' + (font ? ',weightedFontFamily' : '') } },
      );
    }
  };
  walk(doc?.tabs);
  return out;
}


// При вставке из Google Документов/чата через пустую строку восстанавливаем обычные интервалы.
// Только главы с систематическими пустыми абзацами и без заданных интервалов.
// Пустые строки сцен, таблицы и текстовые стили не переписываем.
export function chapterFormatRequests(doc) {
  const out = [], PT = n => ({ magnitude: n, unit: 'PT' });
  const text = e => (e.paragraph?.elements || []).map(x => x.textRun?.content || '').join('');
  const blank = e => !!e?.paragraph && text(e) === '\n' && e.endIndex - e.startIndex === 1 &&
    (e.paragraph.elements || []).every(x => !!x.textRun);
  const walk = list => {
    for (const t of list || []) {
      walk(t.childTabs);
      const {tabId, title} = t.tabProperties || {};
      if (!tabId || !/^\s*(пролог|глава|эпилог)/i.test(title || '')) continue;
      const p = (t.documentTab?.body?.content || []).filter(e => !e.sectionBreak);
      if (p.some(e => !e.paragraph)) continue;
      const nonempty = p.filter(e => text(e).trim());
      if (nonempty.length < 5 || !isChapterTitle(text(nonempty[0]).trim().replace(/\u000b/g,' '))) continue;
      const body = nonempty.slice(1);
      const gaps = [];
      for (let i=1;i<p.length-1;i++) {
        const e=p[i];
        if (blank(e) && text(p[i-1]).trim() && text(p[i+1]).trim() &&
            p[i-1].endIndex===e.startIndex && e.endIndex===p[i+1].startIndex) gaps.push(e);
      }
      if (gaps.length < 3 || gaps.length < (nonempty.length-1)*0.6 ||
          body.some(e => pt(e.paragraph.paragraphStyle?.spaceAbove) || pt(e.paragraph.paragraphStyle?.spaceBelow))) continue;
      const range = (startIndex,endIndex) => ({startIndex,endIndex,tabId});
      out.push({updateParagraphStyle:{range:range(body[0].startIndex,body.at(-1).endIndex-1),paragraphStyle:{spaceAbove:PT(12),spaceBelow:PT(12)},fields:'spaceAbove,spaceBelow'}});
      // Заголовок и первый абзац оформляет titleRequests. Индексы выше первого абзаца остаются прежними.
      for (const e of gaps.reverse()) if (e.startIndex >= body[0].endIndex) out.push({deleteContentRange:{range:range(e.startIndex,e.endIndex)}});
    }
  };
  walk(doc?.tabs);
  return [...out,...titleRequests(doc)];
}

// Пустые строки между абзацами (20.11.2026, её жалоба: «опять двойные пробелы перед абзацами»). Браузер при копировании
// абзацев (из чата, с Литнета и даже внутри самой главы) разделяет их пустой строкой — при вставке каждая становилась пустым абзацем.
// Вставка: если абзацы в тексте разделены пустыми строками (большинство переходов) — оставляем один перевод строки.
export function pasteText(s) {
  const t = String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u2028\u2029]/g, '\n');
  const breaks = t.replace(/^\n+|\n+$/g, '').match(/\n(?:[ \t]*\n)*/g) || [];
  const blank = breaks.filter((b) => b.length > 1).length;
  if (!blank || blank < breaks.length * 0.6) return t;
  return t.replace(/\n(?:[ \t]*\n)+/g, '\n');
}
// Глава, где абзацы уже разделены пустыми абзацами (то же «через строку»): убираем пустые абзацы между абзацами текста —
// только если так разделено большинство абзацев (3+ раза); одиночные пустые строки у сцен остаются. → { blocks, n }
export function squeezeBlank(blocks) {
  const empty = (p) => !p.runs.some((r) => r.t.trim());
  let gaps = 0, trans = 0, prev = -1;
  blocks.forEach((p, k) => { if (empty(p)) return; if (prev >= 0) { trans++; if (k - prev > 1) gaps++; } prev = k; });
  if (gaps < 3 || gaps < trans * 0.6) return { blocks, n: 0 };
  const first = blocks.findIndex((p) => !empty(p)), last = blocks.length - 1 - [...blocks].reverse().findIndex((p) => !empty(p));
  const out = blocks.filter((p, k) => !(k > first && k < last && empty(p)));
  return { blocks: out, n: blocks.length - out.length };
}
