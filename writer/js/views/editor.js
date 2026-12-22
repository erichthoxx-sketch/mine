// Редактор главы: текст и оформление — как во вкладке Google Документа (стили абзацев, отступы, выравнивание,
// шрифт, жирный/курсив/подчёркнутый/зачёркнутый). Пишем здесь — черновик на устройстве, сохраняем в Документ по кнопке
// (Ctrl+S) или автоматически. Инструменты писателя: типографика («ёлочки», тире), поиск и замена, режим фокуса,
// статистика (слова, знаки, а.л., за сессию), переход между главами.
import { esc, acts, toast, ask, openSheet, copyRich, download } from '../../../js/ui.js';
import { chapterFromExport } from '../chapter-export.js';
import { createDraftBuffer, completeEditorSave } from '../editor-session.js';
import { bindWritingPlace } from '../editor-resume.js';
import { fmtDate, num, plural } from '../../../js/format.js';
import { ic } from '../../../js/icons.js';
import * as drive from '../drive.js';
import './legend.js';
import { openPrompts } from './notebook.js';
import { findTab, contentToBlocks, blocksText, contentEnd, saveRequests, namedStylesOf, textStats, nextChapterTab, chapterTabPlacement, isChapterTitle, pasteText } from '../docedit.js';
import { alNum, chapterList } from '../wcalc.js';
import { cleanText, cleanedMsg } from '../../../js/cleantext.js';
import { editorToolbar, editorFindBar } from '../editor-ui.js';
import { toggleWatermarkHighlights, clearWatermarkHighlights, updateWatermarkVisibility } from '../watermark-highlight.js';

const app = () => window.__app;
let ed = null; // { key, bookId, title, tabId, status, html, baseText, dirty, savedAt, err, draft, named, startChars }
const draftKey = (k) => 'ed:' + k;
const volatileDrafts = new Map(); // текущая вкладка браузера, если хранилище переполнено
function currentDraft(key) { const draft = volatileDrafts.get(key) || ls.get(draftKey(key)); return typeof draft?.html === 'string' ? draft : null; }
function forgetDraft(key) { volatileDrafts.delete(key); ls.del(draftKey(key)); }
function putDraft(key, draft) {
  const ok = ls.set(draftKey(key), draft);
  if (ok) volatileDrafts.delete(key); else volatileDrafts.set(key, draft);
  if (ed?.key === key) { ed.localSave = ok ? 'saved' : 'failed'; setStatus(); }
  return ok;
}
// Последняя подтверждённая копия только для чтения, отдельно от черновиков.
const previewKey = (b, title) => 'ed-preview:' + JSON.stringify([app()?.store?.user?.uid || '', b.fileId, title]);
const ls = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ок */ } },
};
const pref = (k, d) => { const v = ls.get('edPref'); return v && v[k] !== undefined ? v[k] : d; };
const setPref = (k, v) => ls.set('edPref', { ...(ls.get('edPref') || {}), [k]: v });

// ---------- абзацы ⇄ HTML редактора ----------
const TAG = { TITLE: 'h1', SUBTITLE: 'h6', HEADING_1: 'h2', HEADING_2: 'h3', HEADING_3: 'h4', HEADING_4: 'h5' };
const NAMED = { H1: 'TITLE', H6: 'SUBTITLE', H2: 'HEADING_1', H3: 'HEADING_2', H4: 'HEADING_3', H5: 'HEADING_4' };
const ALIGN = { CENTER: 'center', END: 'right', JUSTIFIED: 'justify' };
const ALIGN_BACK = { center: 'CENTER', right: 'END', justify: 'JUSTIFIED', left: '', start: '' };
// размеры из Документа (pt) — в em относительно обычного текста, чтобы масштаб редактора их сохранял
const em = (v, base) => `${+(v / base).toFixed(3)}em`;
function blockStyle(st, named, base) {
  const eff = { ...(named[st.n || 'NORMAL_TEXT']?.st || {}), ...(named.NORMAL_TEXT?.st?.ls && !st.n ? {} : {}), ...st };
  const css = [];
  if (eff.a && ALIGN[eff.a]) css.push(`text-align:${ALIGN[eff.a]}`);
  if (eff.fi != null) css.push(`text-indent:${em(eff.fi, base)}`);
  if (eff.il != null) css.push(`margin-left:${em(eff.il, base)}`);
  if (eff.sa != null) css.push(`--ed-space-before:${em(eff.sa, base)}`, `margin-top:var(--ed-space-before)`);
  if (eff.sb != null) css.push(`margin-bottom:${em(eff.sb, base)}`);
  if (eff.ls != null) css.push(`line-height:${+(eff.ls / 100 * 1.25).toFixed(2)}`);
  return css.join(';');
}
function runHtml(r, base) {
  let h = esc(r.t).replace(/\n/g, '<br>');
  if (r.s) h = `<s>${h}</s>`;
  if (r.u) h = `<u>${h}</u>`;
  if (r.i) h = `<i>${h}</i>`;
  if (r.b) h = `<b>${h}</b>`;
  if (r.c) h = `<span data-c="${esc(r.c)}" style="color:${esc(r.c)}">${h}</span>`;
  if (r.f || r.z) h = `<span${r.f ? ` data-f="${esc(r.f)}"` : ''}${r.z ? ` data-z="${r.z}"` : ''} style="${r.f ? `font-family:'${esc(r.f)}',inherit;` : ''}${r.z ? `font-size:${em(r.z, base)}` : ''}">${h}</span>`;
  return h;
}
export function blocksToHtml(blocks, named = {}, base = 12) {
  return (blocks.length ? blocks : [{ st: {}, runs: [] }]).map((p) => {
    const tag = TAG[p.st?.n] || 'p', rest = { ...(p.st || {}) };
    delete rest.n;
    return `<${tag} data-st='${esc(JSON.stringify(rest))}' style="${blockStyle(p.st || {}, named, base)}">${p.runs.map((r) => runHtml(r, base)).join('') || '<br>'}</${tag}>`;
  }).join('');
}
// «rgb(11, 107, 79)» → «#0b6b4f» (пусто — если цвета нет)
const cssHex = (v) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || ''); return m ? '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('') : /^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : ''; };
function htmlToBlocks(root) {
  const blocks = [];
  let cur = [], curSt = {};
  const push = () => { blocks.push({ st: curSt, runs: cur }); cur = []; };
  const stOf = (el) => {
    let st = {};
    try { st = JSON.parse(el.getAttribute('data-st') || '{}'); } catch { st = {}; }
    const n = NAMED[el.tagName];
    if (n) st.n = n; else delete st.n;
    const a = el.style?.textAlign;
    if (a !== undefined && a !== '') { const v = ALIGN_BACK[a]; if (v) st.a = v; else delete st.a; }
    return st;
  };
  const walk = (node, f) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { if (n.nodeValue) cur.push({ t: n.nodeValue, b: f.b, i: f.i, u: f.u, s: f.s, ...(f.f ? { f: f.f } : {}), ...(f.z ? { z: f.z } : {}), ...(f.c ? { c: f.c } : {}) }); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName, sty = n.style || {};
      if (tag === 'BR') { if (n !== n.parentNode.lastChild || n.parentNode === root) cur.push({ t: '\n', ...f }); continue; }
      const block = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE)$/.test(tag);
      if (block) { if (cur.length) push(); curSt = stOf(n); }
      const nf = {
        b: f.b || tag === 'B' || tag === 'STRONG' || /bold|[6-9]00/.test(sty.fontWeight || ''),
        i: f.i || tag === 'I' || tag === 'EM' || sty.fontStyle === 'italic',
        u: f.u || tag === 'U' || /underline/.test(sty.textDecoration || sty.textDecorationLine || ''),
        s: f.s || tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || /line-through/.test(sty.textDecoration || sty.textDecorationLine || ''),
        f: n.getAttribute?.('data-f') || f.f, z: Number(n.getAttribute?.('data-z')) || f.z,
        c: n.getAttribute?.('data-c') || cssHex(sty.color) || n.getAttribute?.('color') || f.c,
      };
      walk(n, nf);
      if (block) push();
    }
  };
  walk(root, { b: false, i: false, u: false, s: false });
  if (cur.length) push();
  // перевод строки внутри абзаца (Shift+Enter) — оставляем; пустой хвост — убираем
  for (const p of blocks) { if (p.runs.length && p.runs[p.runs.length - 1].t === '\n') p.runs.pop(); }
  while (blocks.length > 1 && !blocks[blocks.length - 1].runs.length) blocks.pop();
  const same = (a, b) => a.b === b.b && a.i === b.i && a.u === b.u && a.s === b.s && a.f === b.f && a.z === b.z && a.c === b.c;
  return blocks.map((p) => ({ st: p.st, runs: p.runs.reduce((a, r) => { const l = a[a.length - 1]; if (l && same(l, r)) l.t += r.t; else a.push({ ...r }); return a; }, []) }));
}

// Глава уже открыта, а её правили в самом Документе (с телефона, в Google Документах) — подтягиваем свежий текст:
// при возвращении к главе и во вкладку. Есть несохранённые правки здесь — текст не заменяем, а предупреждаем.
let pullAt = 0;
async function pullFresh(b) {
  if (!ed || ed.status !== 'ready' || ed.localOnly || ed.saving || Date.now() - pullAt < 20e3 || !drive.hasFreshToken()) return;
  pullAt = Date.now();
  const current = ed;
  try {
    const doc = await drive.getChapterDoc(b.fileId), tab = findTab(doc, ed.tabId || ed.title);
    const content = tab ? tab.documentTab?.body?.content : (doc.tabs ? null : doc.body?.content);
    if (!content || ed !== current || ed.saving) return;
    const nextBlocks = contentToBlocks(content), nextText = blocksText(nextBlocks);
    const nextNamed = tab ? namedStylesOf(tab) : {}, nextBase = nextNamed.NORMAL_TEXT?.run?.z || 12;
    const nextHtml = blocksToHtml(nextBlocks, nextNamed, nextBase);
    if (nextText === ed.baseText && nextHtml === ed.baseHtml) return;
    if (ed.dirty) { ed.conflict = { text: nextText, html: nextHtml }; setStatus(); return; }
    if (ed.draft) return;
    await load(current.key, b, current.title, { doc, resumeTab: current.tabId });
  } catch { /* нет сети — в следующий раз */ }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !ed || !/^\/ed\//.test(app()?.ui?.route || '')) return;
  const b = app().ctx().wbooksById[ed.bookId]; if (b) { pullAt = 0; pullFresh(b); }
});
// Резервный текст доступен через Drive, даже если тяжёлый запрос Docs завис.
// Не выдаём экспорт без tabId и стилей за редактируемый оригинал.
async function exportPreview(current, b) {
  if (ed !== current || current.status === 'ready') return;
  const meta = (b.tabs || []).find(t => t.title === current.title);
  if (!meta?.lead || !Number.isSafeInteger(meta.chars)) return;
  current.exportLoading = true;
  try {
    const raw = await drive.exportChapterText(b.fileId);
    const text = chapterFromExport(raw, meta);
    if (!text) throw Error('Не удалось однозначно сверить главу с последней синхронизацией.');
    if (ed !== current) return;
    if (!current.preview || blocksText(current.preview.blocks || []) !== text) {
      const blocks = text.split('\n').map((t,i) => ({
        st: i===0 ? {n:'HEADING_1',a:'CENTER',sa:0,sb:18} : {sa:i===1?0:12,sb:12},
        runs: t ? [{t,b:i===0,...(i===0?{z:14}:{})}] : []
      }));
      current.preview = {blocks, named:{}, base:11, tabId:current.preview?.tabId || meta.tabId || '', at:new Date().toISOString(), source:'export'};
    }
  } catch(e) { if (ed === current) current.exportErr = e.message || String(e); }
  finally {
    if (ed === current) {
      current.exportLoading = false;
      if (app().ui.route.startsWith('/ed/')) app().rerender();
    }
  }
}
// ---------- загрузка главы ----------
async function load(key, b, title, { authorize = false, doc = null, resumeTab = '' } = {}) {
  draftBuffer.flush(); clearTimeout(autoTimer); clearTimeout(hist.timer);
  const current = { key, bookId: b.id, title, resumeTab, status: 'loading', draft: currentDraft(key), preview: ls.get(previewKey(b, title)) };
  ed = current;
  let reserveTimer;
  try {
    if (authorize) await drive.ensureToken();
    if (ed !== current) return;
    if (!doc) {
      reserveTimer = setTimeout(() => { void exportPreview(current, b); }, 4000);
      doc = await drive.getChapterDoc(b.fileId);
    }
    if (ed !== current) return;
    const tab = findTab(doc, resumeTab || title);
    const openedTitle = tab?.tabProperties?.title || title;
    if (resumeTab && !tab && doc.tabs?.length) throw new Error('Вкладка главы больше не найдена в Google Документе.');
    const content = tab ? tab.documentTab?.body?.content : (doc.tabs ? null : doc.body?.content);
    if (!content) throw new Error(`вкладка «${title}» не найдена в документе`);
    const named = tab ? namedStylesOf(tab) : {};
    const blocks = contentToBlocks(content), base = named.NORMAL_TEXT?.run?.z || 12;
    const draft = currentDraft(key);
    const text = blocksText(blocks);
    const html = blocksToHtml(blocks, named, base);
    ls.set(previewKey(b, title), { blocks, named, base, tabId: tab?.tabProperties?.tabId || '', at: new Date().toISOString() });
    pullAt = Date.now(); // первый рендер не запускает повторную загрузку всей книги
    ed = { key, bookId: b.id, title: openedTitle, tabId: tab?.tabProperties?.tabId || '', status: 'ready', named, base, font: named.NORMAL_TEXT?.run?.f || '',
      html, baseHtml: html, baseText: text, baseRevision: doc.revisionId || '', dirty: false, startChars: textStats(blocks).chars,
      draft: draft && (draft.text !== text || (typeof draft.html === 'string' && draft.html !== html)) ? draft : null };
  } catch (e) {
    if (ed !== current) return;
    Object.assign(current, { status: 'error', auth: e instanceof drive.NeedAuth, err: e.message });
    if (!current.auth && !current.exportLoading && !current.preview && !current.exportErr) void exportPreview(current, b);
  } finally { clearTimeout(reserveTimer); }
  if (app().ui.route.startsWith('/ed/')) app().rerender();
}

export function editorView(a, bookId, title) {
  const c = a.ctx(), b = c.wbooksById[bookId];
  if (!b) return { html: '<div class="card"><p>Книга не найдена.</p></div>' };
  const key = `${bookId}:${title}`;
  const request = a.ui.lastWritingRequest;
  a.ui.lastWritingRequest = null;
  const resumeTab = request?.bookId === bookId && request.title === title ? request.tabId : '';
  if (!ed || ed.key !== key || (resumeTab && ed.tabId !== resumeTab) || (ed.status === 'error' && request)) load(key, b, title, { resumeTab });
  else pullFresh(b);
  if (ed.status === 'ready') title = ed.title;
  const eb = a.ui.edBack || '', backTo = eb.startsWith('/legend/') ? 'К Легенде' : eb.startsWith('/mk/') ? 'К маркетингу' : 'К книге';
  const back = `<a class="btn back" href="#" data-act="ed.back" data-id="${b.id}">← ${backTo}</a>`;
  const tabId = ed.tabId || ed.preview?.tabId || '';
  const google = b.fileId ? `<a class="btn" href="https://docs.google.com/document/d/${encodeURIComponent(b.fileId)}/edit${tabId ? '?tab=' + encodeURIComponent(tabId) : ''}" target="_blank" rel="noopener noreferrer">Открыть в Google Документах</a>` : '';
  const preview = ed.preview?.blocks ? `<div class="ed-paper"><p class="small muted">${ed.preview.source === 'export' ? 'Текст из резервной выгрузки Google Диска. Оригинальные стили недоступны; редактирование в Документах.' : 'Последняя загруженная копия · только чтение до связи с Google'}</p><button class="btn" data-act="ed.copyPreview">Скопировать текст главы</button><div class="editor" style="--ed-zoom:${pref('zoom', 1)}">${blocksToHtml(ed.preview.blocks, ed.preview.named, ed.preview.base)}</div></div>` : '';
  const diagnostic = `<p class="small muted">Версия ${esc(window.__V || 'локальная')} · ${ed.exportLoading ? 'Читаю резервную выгрузку Диска…' : ed.exportErr ? 'Резервная выгрузка: ' + esc(ed.exportErr) : ed.preview?.source === 'export' ? 'Резервный текст загружен' : 'Основной источник: Google Docs API'}</p>`;
  if (ed.status === 'loading') return { html: `<p>${back}</p><div class="card"><p class="muted" role="status">Загружаю «${esc(title)}» из Google Документа…</p><div class="row"><button data-act="ed.reload">Повторить загрузку</button>${google}</div>${diagnostic}</div>${draftAlert(ed.draft)}${preview}` };
  if (ed.status === 'error') {
    const detail = ed.auth ? 'Обновите доступ к Google, чтобы открыть главу.' : ed.err;
    return { html: `<p>${back}</p><div class="card"><p role="alert">Не получилось открыть главу. ${esc(detail)}</p>
      <div class="row"><button class="primary" data-act="ed.reload">${ed.auth ? 'Подключить Google и открыть главу' : 'Попробовать ещё раз'}</button>${google}</div>${diagnostic}</div>${draftAlert(ed.draft)}${preview}` };
  }
  const chs = chapterList(b).map((t) => t.title), i = chs.indexOf(title);
  const prev = i > 0 ? chs[i - 1] : null, next = i >= 0 && i < chs.length - 1 ? chs[i + 1] : null;
  const zoom = pref('zoom', 1), auto = pref('auto', true);
  const html = `
  <div class="ed-bar">
    <div class="ed-nav">${back}
      <div class="ed-chapter">${prev ? `<button class="ed-ic" data-act="ed.goto" data-t="${esc(prev)}" title="${esc(prev)}" aria-label="Предыдущая глава">${ic('chevron')}</button>` : '<span class="ed-ic-gap"></span>'}
        <select data-chg="ed.pick" aria-label="Глава">${chs.map((t) => `<option${t === title ? ' selected' : ''}>${esc(t)}</option>`).join('')}${i < 0 ? `<option selected>${esc(title)}</option>` : ''}</select>
        ${next ? `<button class="ed-ic" data-act="ed.goto" data-t="${esc(next)}" title="${esc(next)}" aria-label="Следующая глава"><span class="flip">${ic('chevron')}</span></button>` : '<span class="ed-ic-gap"></span>'}
        <button class="ed-ic ed-add" data-act="ch.add" data-id="${b.id}" title="Новая глава — отдельная вкладка в Google Документе" aria-label="Новая глава">${ic('plus')}</button><button class="ed-ic ed-leg" data-act="leg.peek" data-id="${b.id}" data-t="${esc(title)}" title="Легенда: план этой главы и её персонажи" aria-label="Легенда главы">${ic('books')}</button><button class="ed-ic" data-act="ed.prompts" data-id="${b.id}" data-t="${esc(title)}" title="Промты для этой главы — с подставленной Легендой" aria-label="Промты">${ic('prompt')}</button><button class="ed-ic ed-focus-btn" data-act="ed.focus" title="Режим фокуса: только текст. Выйти — Esc" aria-label="Режим фокуса">${ic('eye')}</button></div>
      <span class="ed-status" id="edstat" role="status">${statusText()}</span>
      <label class="ed-auto" title="Сохранять в Google Документ само, через полминуты после правки"><input type="checkbox" data-chg="ed.auto"${auto ? ' checked' : ''}> автосохранение</label>
      <button class="primary" data-act="ed.save" title="Ctrl+S"${ed.draft ? ' disabled' : ''}>${ed.localOnly ? 'Подключить Google и сохранить' : 'Сохранить в Документ'}</button>
    </div>
    ${editorToolbar('ed')}
    <div class="ed-wm-row" hidden><button class="ed-ic ed-wm-btn" type="button" data-act="ed.watermark" aria-pressed="false" title="Экспериментальная статистическая подсветка токенов">Подсветить шифр</button><span class="ed-wm-status" id="ed-wm-status" role="status" hidden></span></div>
    ${editorFindBar('ed')}
  </div>
  ${draftAlert(ed.draft)}
  <div class="alert alert-thin ed-draft ed-save-warning" id="ed-save-warning"${saveWarning() ? '' : ' hidden'}>${saveWarning()}</div>
  ${archiveLine(c.settings?.archive)}
  <div class="ed-paper"><div class="ed-stats" id="edstats"></div><div class="editor" id="ed" contenteditable="${!ed.draft}" spellcheck="true" lang="ru" style="--ed-zoom:${zoom};${ed.font ? `font-family:'${esc(ed.font)}',Georgia,'Times New Roman',serif` : ''}">${ed.html}</div></div>`;
  return { html, after: wire };
}
function draftAlert(draft) {
  if (typeof draft?.html !== 'string') return '';
  const date = draft.at ? ` от ${fmtDate(draft.at.slice(0, 10))} ${draft.at.slice(11, 16)}` : '';
  return `<div class="alert alert-thin ed-draft">${volatileDrafts.get(ed.key) === draft ? 'В этой вкладке браузера остался черновик' : 'На этом устройстве есть черновик'}${date}.
    <button class="link" data-act="ed.useDraft">Открыть черновик</button>
    <button class="link" data-act="ed.exportDraft">Скачать отдельную копию</button>
    <button class="link" data-act="ed.dropDraft">Отбросить</button></div>`;
}
function archiveLine(a) {
  if (!a?.lastRun && !a?.checkedAt) return '';
  const day = (t) => t ? esc(fmtDate(t.slice(0, 10))) : '';
  return `<p class="small muted ed-archive-status">Архив книг: ${a.lastRun ? 'последний запуск ' + day(a.lastRun) : 'сведений о запуске нет'}${a.ok === false ? ' · есть ошибки' : ''}${a.checkedAt ? ' · проверен ' + day(a.checkedAt) : ''}. Это не подтверждение сохранения главы.</p>`;
}
function statusText() {
  if (!ed || ed.status !== 'ready') return '';
  if (ed.draft) return 'Есть черновик для восстановления';
  const local = ed.localSave === 'saved' ? 'черновик сохранён на устройстве' :
    ed.localSave === 'failed' ? 'не сохранилось на устройстве' : 'черновик ещё не записан';
  if (ed.saving) return 'Сохраняю в Google…';
  if (ed.conflict) return `Версии различаются · ${local}`;
  if (ed.saveError) return `Сохранение в Google не подтверждено · ${local}`;
  if (ed.dirty) return `${ed.localOnly ? 'Google не подключён · ' : ''}${local}`;
  return ed.savedAt ? `✓ Сохранено в Google в ${ed.savedAt}` : '✓ Загружено из Google';
}
function saveWarning() {
  if (!ed || ed.draft || (!ed.dirty && !ed.conflict && !ed.saveError)) return '';
  return `${ed.localSave === 'failed' ? 'Браузер не записал черновик. Скачайте копию перед выходом. ' : ''}
    ${ed.saveError ? esc(ed.saveError) + ' ' : ''}
    ${ed.conflict ? 'Текст в Google не заменён. <button class="link" data-act="ed.compare">Сравнить версии</button> ' : ''}
    <button class="link" data-act="ed.exportDraft">Скачать отдельную копию</button>`;
}
const setStatus = () => {
  const st = document.getElementById('edstat'); if (st) st.textContent = statusText();
  const warning = document.getElementById('ed-save-warning');
  if (warning) {
    const html = saveWarning();
    if (warning.innerHTML !== html) warning.innerHTML = html;
    warning.hidden = !html;
  }
};
let autoTimer;
const draftBuffer = createDraftBuffer(putDraft);
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => draftBuffer.flush());
  window.addEventListener('beforeunload', (e) => {
    draftBuffer.flush();
    if (volatileDrafts.size) { e.preventDefault(); e.returnValue = ''; }
  });
}
function snapshotAt(current, el, blocks = htmlToBlocks(el)) {
  return { html: el.innerHTML, text: blocksText(blocks), at: new Date().toISOString(),
    baseText: current.baseText, baseHtml: current.baseHtml, baseRevision: current.baseRevision, tabId: current.tabId };
}
function stats(el) {
  const s = textStats(htmlToBlocks(el)), box = document.getElementById('edstats');
  if (!box) return;
  const diff = s.chars - (ed.startChars || 0);
  box.innerHTML = `<span><b>${num(s.words)}</b> <i>${plural(s.words, ['слово', 'слова', 'слов'])}</i></span><span><b>${num(s.chars)}</b> <i>зн.</i></span><span><b>${alNum(s.chars)}</b> <i>а.л.</i></span><span class="es-sess"><b class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : '−'}${num(Math.abs(diff))}</b> <i>зн. за сессию</i></span>`;
  selStats();
}
// Выделила текст — в колонке цифр справа (там же, где знаки главы) появляется «в выделенном»; сняла выделение — строка исчезает.
// Отдельную плашку внизу она отвергла: «показываться должно там же, где обычные символы, справа».
function selStats() {
  const el = document.getElementById('ed'), box = document.getElementById('edstats');
  if (!el || !box) return;
  const sel = document.getSelection();
  const inside = sel && sel.rangeCount && !sel.isCollapsed && el.contains(sel.anchorNode) && el.contains(sel.focusNode);
  const t = inside ? sel.toString().replace(/\r?\n/g, '') : '';
  let span = box.querySelector('.es-sel');
  if (!t.length) { span?.remove(); return; }
  if (!span) { span = document.createElement('span'); span.className = 'es-sel'; box.prepend(span); }
  span.innerHTML = `<b>${num(t.length)}</b> <i>зн. выделено</i>`;
}
if (typeof document !== 'undefined') document.addEventListener('selectionchange', selStats);
function wire() {
  clearWatermarkHighlights(true);
  void updateWatermarkVisibility();
  const el = document.getElementById('ed');
  if (!el || ed.draft) return;
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch { /* старый браузер */ }
  stats(el);
  const current = ed;
  const changed = () => {
    if (ed !== current || current.draft) return;
    current.html = el.innerHTML; current.dirty = true; current.localSave = 'pending'; setStatus();
    draftBuffer.stage(current.key, snapshotAt(current, el));
    stats(el);
    clearTimeout(autoTimer);
    if (!current.localOnly && !current.conflict && pref('auto', true)) autoTimer = setTimeout(() => { if (ed === current) save({ auto: true }); }, 30000);
  };
  el.addEventListener('input', () => { clearWatermarkHighlights(true); changed(); snap(el); });
  hist.stack = [{ html: el.innerHTML, caret: null }]; hist.i = 0;
  const attachedBook = app().ctx().wbooksById[current.bookId];
  if (!current.localOnly || current.tabId) bindWritingPlace(el, { fileId: attachedBook?.fileId, tabId: current.tabId, title: current.title }, app().store.user?.uid);
  const q = document.getElementById('edq');
  q?.addEventListener('input', () => { fnd.i = -1; findStep(1); });
  q?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') acts['ed.find'](); });
  // типографика: «ёлочки», длинное тире из «--», в начале абзаца «- » → «— »
  el.addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertText' || !e.data) return;
    const sel = window.getSelection(), node = sel.anchorNode, off = sel.anchorOffset;
    const before = node && node.nodeType === 3 ? node.nodeValue.slice(0, off) : '';
    if (e.data === '"') { e.preventDefault(); document.execCommand('insertText', false, /(^|[\s(«—–-])$/.test(before) ? '«' : '»'); return; }
    if (e.data === '-' && before.endsWith('-')) { e.preventDefault(); document.execCommand('delete'); document.execCommand('insertText', false, '—'); return; }
    if (e.data === ' ' && /^\s*-$/.test(before)) { e.preventDefault(); document.execCommand('delete'); document.execCommand('insertText', false, '— '); }
  });
  // вставка — только текстом, без чужого оформления и без невидимых символов
  el.addEventListener('paste', (e) => {
    e.preventDefault();
    const x = cleanText((e.clipboardData || window.clipboardData).getData('text/plain'));
    document.execCommand('insertText', false, pasteText(x.text)); // абзацы без пустых строк между ними
    if (x.n) toast(cleanedMsg(x.n));
  });
  // курсор в абзаце → показываем его стиль
  document.addEventListener('selectionchange', syncStyle);
  // кнопки панели не забирают фокус у текста
  document.querySelector('.ed-tools')?.addEventListener('mousedown', (e) => { if (e.target.tagName !== 'SELECT') e.preventDefault(); });
}
function curBlock() {
  const sel = window.getSelection(), el = document.getElementById('ed');
  let n = sel && sel.anchorNode;
  while (n && n !== el && !(n.nodeType === 1 && /^(P|DIV|H[1-6])$/.test(n.tagName) && n.parentNode === el)) n = n.parentNode;
  return n && n !== el ? n : null;
}
function syncStyle() {
  const s = document.querySelector('.ed-style'), b = curBlock();
  if (s && b) s.value = NAMED[b.tagName] || 'NORMAL_TEXT';
}
function selectedBlocks() {
  const el = document.getElementById('ed'), sel = window.getSelection();
  if (!el || !sel.rangeCount) return [];
  const r = sel.getRangeAt(0);
  return [...el.children].filter((b) => r.intersectsNode(b));
}
// Доступ Google живёт час. Пока открыт редактор, при любом нажатии (курсор в текст, кнопка панели) берём новый доступ заранее —
// окно Google без вопросов, доступ уже дан; без нажатия браузер окно не пустит. Иначе автосохранение молча вставало,
// а правки копились только черновиком на устройстве
let tokenAsk = false;
const freshToken = (e) => {
  if (ed?.status !== 'ready' || ed.localOnly || ed.conflict || tokenAsk || !/^\/ed\//.test(app()?.ui?.route || '') || !drive.isConnected() || !drive.tokenSoon()) return;
  if (e.target.closest?.('[data-act="ed.save"]')) return; // «Сохранить в Документ» берёт доступ сама
  tokenAsk = true;
  drive.connect().then(() => { if (ed?.dirty) save({ auto: true }); }).catch(() => {}).finally(() => { tokenAsk = false; });
};
if (typeof document !== 'undefined') { document.addEventListener('mousedown', freshToken, true); document.addEventListener('touchend', freshToken, true); }
// сохранить в Google Документ (вручную или авто)
async function save({ auto = false } = {}) {
  const current = ed, el = document.getElementById('ed'), c = app().ctx(), b = current && c.wbooksById[current.bookId];
  if (!el || !b || current.saving || !current.dirty || current.draft) return;
  if (auto && (current.localOnly || current.conflict || !navigator.onLine || !drive.hasFreshToken())) return;
  const blocks = htmlToBlocks(el), snapshot = snapshotAt(current, el, blocks);
  current.html = snapshot.html;
  draftBuffer.flush(); putDraft(current.key, snapshot);
  current.saving = true; current.saveError = ''; setStatus();
  try {
    if (!auto) await drive.ensureToken();
    if (ed !== current) return;
    const doc = await drive.getChapterDoc(b.fileId);
    if (ed !== current) return;
    // По известному ID, а не по одноимённой вкладке; при сомнении не меняем документ.
    const tab = findTab(doc, current.tabId || current.title);
    const content = tab ? tab.documentTab?.body?.content : (doc.tabs ? null : doc.body?.content);
    if (!content || (current.tabId && tab?.tabProperties?.tabId !== current.tabId)) throw Error('Вкладка главы не найдена.');
    if (!doc.revisionId) throw Error('Google не вернул версию документа. Запись остановлена.');
    if (content.some(x => !x.paragraph && !x.sectionBreak || x.paragraph?.elements?.some(y => !y.textRun))) {
      throw Error('В главе есть элементы, которые этот редактор не может сохранить. Откройте её в Google Документах.');
    }
    const remoteBlocks = contentToBlocks(content), remoteText = blocksText(remoteBlocks);
    const remoteNamed = tab ? namedStylesOf(tab) : {}, remoteBase = remoteNamed.NORMAL_TEXT?.run?.z || 12;
    const remoteHtml = blocksToHtml(remoteBlocks, remoteNamed, remoteBase);
    const knownRevision = current.baseRevision && doc.revisionId === current.baseRevision;
    const knownContent = typeof current.baseHtml === 'string' && remoteHtml === current.baseHtml && remoteText === current.baseText;
    if (!knownRevision && !knownContent) {
      current.conflict = { text: remoteText, html: remoteHtml };
      return;
    }
    const tabId = tab?.tabProperties?.tabId || '';
    const reply = await drive.docUpdate(b.fileId, saveRequests(blocks, tabId, contentEnd(content)), { revisionId: doc.revisionId });
    const clean = completeEditorSave(current, snapshot);
    current.localOnly = false;
    current.tabId = tabId;
    current.baseRevision = reply?.writeControl?.requiredRevisionId || '';
    current.baseHtml = blocksToHtml(blocks, remoteNamed, remoteBase);
    if (ed === current) {
      draftBuffer.flush();
      if (clean) {
        forgetDraft(current.key);
        if (!auto) toast('Глава сохранена в Google Документ');
      } else {
        const editor = document.getElementById('ed');
        if (editor) putDraft(current.key, snapshotAt(current, editor));
      }
    }
    try { const { refreshOne } = await import('./books.js'); await refreshOne(app(), app().ctx().wbooksById[b.id], true); } catch { /* текст подтверждён независимо от обновления счётчиков */ }
  } catch (e) {
    current.saveError = e?.message || 'Google не подтвердил запись.';
  } finally {
    current.saving = false;
    if (ed === current) {
      setStatus();
      if (current.dirty && !current.conflict && !current.saveError && current.baseText === snapshot.text && pref('auto', true)) {
        clearTimeout(autoTimer);
        autoTimer = setTimeout(() => { if (ed === current) save({ auto: true }); }, 30000);
      }
    }
  }
}

// ---------- история правок: снимки текста с положением курсора; много шагов назад и вперёд ----------
const hist = { stack: [], i: -1, timer: null, lock: false };
function caretOffset(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !el.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(sel.anchorNode, sel.anchorOffset);
  return r.toString().length;
}
function setCaret(el, off) {
  if (off == null) return;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n, left = off;
  while ((n = w.nextNode())) { if (left <= n.nodeValue.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(r); return; } left -= n.nodeValue.length; }
}
function snap(el, now = false) {
  if (hist.lock) return;
  const take = () => {
    const html = el.innerHTML;
    if (hist.stack[hist.i]?.html === html) return;
    hist.stack = hist.stack.slice(0, hist.i + 1);
    hist.stack.push({ html, caret: caretOffset(el) });
    if (hist.stack.length > 300) hist.stack.shift();
    hist.i = hist.stack.length - 1;
  };
  clearTimeout(hist.timer);
  if (now) take(); else hist.timer = setTimeout(take, 400); // печать слова — один шаг
}
function histGo(dir) {
  const el = document.getElementById('ed');
  if (!el) return false;
  clearTimeout(hist.timer); snap(el, true);
  const j = hist.i + dir;
  if (j < 0 || j >= hist.stack.length) return false;
  hist.i = j; hist.lock = true;
  el.innerHTML = hist.stack[j].html; setCaret(el, hist.stack[j].caret); el.focus();
  el.dispatchEvent(new Event('input'));
  hist.lock = false;
  return false;
}
// Режим фокуса (12.11.2026, её просьба; только компьютер): на экране один текст — меню, шапка и панель уходят,
// панель выезжает, если подвести мышь к верхнему краю. Выход — Esc, крестик или та же кнопка. Текст и Документ не трогает.
export function setFocusMode(on) {
  const h = document.documentElement;
  if (h.classList.contains('ed-focus') === !!on) return;
  h.classList.toggle('ed-focus', !!on);
  try { if (on) h.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); } catch { /* без полного экрана — тоже фокус */ }
  if (on) document.getElementById('ed')?.focus();
}
acts['ed.focus'] = () => { setFocusMode(!document.documentElement.classList.contains('ed-focus')); return false; };
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.documentElement.classList.contains('ed-focus') && !document.querySelector('.sheet, .ed-find:not([hidden])')) setFocusMode(false); });
  // пока печатает — капсула с инструментами исчезает; движение мыши возвращает её
  document.addEventListener('keydown', (e) => { const h = document.documentElement; if (h.classList.contains('ed-focus') && e.target?.id === 'ed' && !e.ctrlKey && !e.metaKey && e.key.length === 1) h.classList.add('ed-typing'); }, true);
  document.addEventListener('mousemove', () => document.documentElement.classList.remove('ed-typing'));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.documentElement.classList.remove('ed-focus'); });
}
acts['ed.undo'] = () => histGo(-1);
acts['ed.redo'] = () => histGo(1);

// ---------- поиск и замена: все совпадения подсвечены, текущее — выделено, «3 из 12» ----------
const fnd = { list: [], i: -1 };
function findAll(q) {
  const el = document.getElementById('ed'), out = [];
  if (!el || !q) return out;
  const ql = q.toLowerCase(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const v = n.nodeValue.toLowerCase();
    for (let k = v.indexOf(ql); k >= 0; k = v.indexOf(ql, k + ql.length)) { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + q.length); out.push(r); }
  }
  return out;
}
function showFind(focusEditor = false) {
  const q = document.getElementById('edq')?.value || '', out = document.getElementById('edfound');
  fnd.list = findAll(q);
  if (fnd.i >= fnd.list.length) fnd.i = fnd.list.length - 1;
  if (window.CSS?.highlights) {
    CSS.highlights.set('ed-find', new Highlight(...fnd.list));
    if (fnd.list[fnd.i]) CSS.highlights.set('ed-find-cur', new Highlight(fnd.list[fnd.i])); else CSS.highlights.delete('ed-find-cur');
  }
  if (out) out.textContent = !q ? '' : fnd.list.length ? `${fnd.i >= 0 ? fnd.i + 1 : 0} из ${fnd.list.length}` : 'не найдено';
  const r = fnd.list[fnd.i];
  if (r) {
    const rect = r.getBoundingClientRect();
    if (rect.top < 140 || rect.bottom > window.innerHeight - 80) window.scrollBy({ top: rect.top - window.innerHeight / 3, behavior: 'smooth' });
    if (focusEditor || !window.CSS?.highlights) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  }
}
const findStep = (dir) => { const q = document.getElementById('edq')?.value; if (!q) return false; fnd.list = findAll(q); if (!fnd.list.length) { fnd.i = -1; showFind(); return false; } fnd.i = (fnd.i + dir + fnd.list.length) % fnd.list.length; showFind(); return false; };
const clearFind = () => { if (window.CSS?.highlights) { CSS.highlights.delete('ed-find'); CSS.highlights.delete('ed-find-cur'); } fnd.list = []; fnd.i = -1; };
acts['ed.find'] = () => {
  const f = document.getElementById('edfind');
  if (!f) return false;
  f.hidden = !f.hidden;
  if (f.hidden) clearFind();
  else {
    const sel = String(window.getSelection() || '').trim(), q = document.getElementById('edq');
    if (sel && sel.length < 80 && q) q.value = sel;
    q?.focus(); q?.select(); fnd.i = -1; findStep(1);
  }
  return false;
};
acts['ed.findNext'] = () => findStep(1);
acts['ed.findPrev'] = () => findStep(-1);
acts['ed.replaceOne'] = () => {
  const el = document.getElementById('ed'), r = fnd.list[fnd.i], rep = document.getElementById('edr')?.value ?? '';
  if (!el || !r) return findStep(1);
  snap(el, true);
  r.deleteContents(); r.insertNode(document.createTextNode(rep)); el.normalize();
  el.dispatchEvent(new Event('input')); snap(el, true);
  fnd.i -= 1; findStep(1);
  return false;
};
acts['ed.replaceAll'] = () => {
  const q = document.getElementById('edq')?.value, rep = document.getElementById('edr')?.value ?? '', el = document.getElementById('ed');
  if (!q || !el) return false;
  snap(el, true);
  const list = findAll(q).reverse(); // с конца — диапазоны не сдвигаются
  for (const r of list) { r.deleteContents(); r.insertNode(document.createTextNode(rep)); }
  el.normalize();
  const out = document.getElementById('edfound'); if (out) out.textContent = list.length ? `заменено: ${list.length}` : 'не найдено';
  if (list.length) { el.dispatchEvent(new Event('input')); snap(el, true); }
  clearFind();
  return false;
};

// ---------- скопировать всю главу: с оформлением (для редакторов площадок) и простым текстом ----------
// абзац для вставки на площадку (Литнет и др.): только сам абзац, жирный/курсив/подчёркнутый/зачёркнутый и выравнивание по центру или вправо.
// Межстрочный интервал, шрифты, цвета и отступы из Документа не уносим
function cleanPara(b) {
  const n = b.cloneNode(true);
  for (const x of [...n.querySelectorAll('*')].reverse()) {
    const tag = x.tagName.toLowerCase();
    if (/^(b|strong|i|em|u|s|strike|br)$/.test(tag)) { for (const a of [...x.attributes]) x.removeAttribute(a.name); }
    else x.replaceWith(...x.childNodes);
  }
  const al = b.style.textAlign;
  return { h: n.innerHTML.replace(/(<br>)+$/, ''), al: al === 'center' || al === 'right' ? al : '' };
}
acts['ed.copy'] = async () => {
  const el = document.getElementById('ed');
  if (!el) return false;
  // без названия главы: «Глава 3.», «Пролог» и пустые строки после него в копию не идут
  const kids = [...el.children], empty = (n) => !n.textContent.trim();
  let k = 0;
  while (k < kids.length && empty(kids[k])) k++;
  if (kids[k] && (/^H[1-6]$/.test(kids[k].tagName) || isChapterTitle(kids[k].textContent))) { k++; while (k < kids.length && empty(kids[k])) k++; }
  const body = kids.slice(k), box = document.createElement('div');
  body.forEach((n) => box.append(n.cloneNode(true)));
  const text = blocksText(htmlToBlocks(box));
  // абзацы через одну пустую строку (двойной перенос). Абзацы-блоки Литнет показывал с двумя пустыми строками между ними,
  // одинарный перенос — слитно, без промежутка; пустые абзацы самого текста не дублируем
  const parts = body.map(cleanPara).filter((x, i, a) => x.h.trim() || x.al || (i > 0 && a[i - 1].h.trim()));
  const html = `<div>${parts.map((x, i) => (x.al ? `<div style="text-align:${x.al}">${x.h}</div>` : x.h + (i < parts.length - 1 && !parts[i + 1].al ? (x.h.trim() && parts[i + 1].h.trim() ? '<br><br>' : '<br>') : ''))).join('')}</div>`;
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(text);
    toast('Глава скопирована — без названия');
  } catch {
    const r = document.createRange(); r.selectNodeContents(el); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    document.execCommand('copy'); toast('Скопировано всё, вместе с названием');
  }
  return false;
};

acts['ed.save'] = () => { save(); return false; };
acts['ed.watermark'] = async () => { await toggleWatermarkHighlights(); return false; };
// выделение цветом: тёмно-изумрудный, как в Google Документе; на уже выделенном — снимает цвет
const MARK = '#0b6b4f', CLEAR = '#010203';
function colorSel() {
  const el = document.getElementById('ed'), sel = window.getSelection();
  if (!el || !sel.rangeCount || sel.isCollapsed || !el.contains(sel.anchorNode)) { toast('Выделите текст, который пометить цветом'); return false; }
  // помечено ли всё выделенное: смотрим каждый кусок текста внутри выделения, а не только его края
  // (выделенный целиком абзац захватывает начало следующего — по краю казалось «не помечено», и цвет не снимался)
  const rg = sel.getRangeAt(0), root = rg.commonAncestorContainer.nodeType === 3 ? rg.commonAncestorContainer.parentNode : rg.commonAncestorContainer;
  const marked = (n) => n.parentElement?.closest?.('[data-c]')?.getAttribute('data-c') === MARK;
  const parts = [];
  if (rg.commonAncestorContainer.nodeType === 3) parts.push(rg.commonAncestorContainer);
  else for (const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); w.nextNode();) {
    const n = w.currentNode;
    if (!rg.intersectsNode(n)) continue;
    const a = n === rg.startContainer ? rg.startOffset : 0, b = n === rg.endContainer ? rg.endOffset : n.length;
    if (n.textContent.slice(a, b).trim()) parts.push(n);
  }
  const on = parts.length > 0 && parts.every(marked);
  snap(el, true);
  document.execCommand('styleWithCSS', false, true);
  document.execCommand('foreColor', false, on ? CLEAR : MARK);
  for (const sp of el.querySelectorAll('[style*="color"], font[color]')) {
    const c = cssHex(sp.style.color) || (sp.getAttribute('color') || '').toLowerCase();
    if (c === CLEAR) { sp.style.color = ''; sp.removeAttribute('data-c'); sp.removeAttribute('color'); if (!sp.getAttribute('style')) sp.removeAttribute('style'); if (sp.tagName === 'SPAN' && !sp.attributes.length) sp.replaceWith(...sp.childNodes); }
    else if (c === MARK) sp.setAttribute('data-c', MARK);
  }
  el.dispatchEvent(new Event('input')); snap(el, true);
  return false;
}
acts['ed.color'] = () => colorSel();
acts['ed.fmt'] = (d) => { const el = document.getElementById('ed'); el?.focus(); snap(el, true); document.execCommand(d.v); el?.dispatchEvent(new Event('input')); snap(el, true); return false; };
acts['ed.align'] = (d) => { const el = document.getElementById('ed'); snap(el, true); for (const b of selectedBlocks()) b.style.textAlign = d.v === 'left' ? 'left' : d.v; el?.dispatchEvent(new Event('input')); snap(el, true); return false; };
acts['ed.dash'] = () => { document.getElementById('ed')?.focus(); document.execCommand('insertText', false, '— '); return false; };
acts['ed.zoom'] = (d) => { const z = Math.min(1.6, Math.max(0.8, +(pref('zoom', 1) + Number(d.v) * 0.1).toFixed(1))); setPref('zoom', z); document.getElementById('ed')?.style.setProperty('--ed-zoom', z); return false; };
// ---------- новая глава: вкладка в Google Документе сразу за последней главой ----------
// «От автора»: вкладки ещё нет — создаём её в конце Документа и сразу открываем в редакторе
acts['au.add'] = async (d) => {
  const b = app().ctx().wbooksById[d.id];
  if (!b?.fileId) return false;
  const title = 'От автора';
  if (!(b.tabs || []).some((t) => t.title === title)) {
    try { await drive.ensureToken(); await drive.docAddTab(b.fileId, { title }); } catch (e) { toast('Google Документ не дал создать вкладку: ' + e.message); return false; }
    await app().store.put('w_books', { ...b, tabs: [...(b.tabs || []), { title, chars: 0, counted: true }] });
  }
  app().go(`/ed/${b.id}/${encodeURIComponent(title)}`);
};
acts['ch.add'] = async (d) => {
  const b = app().ctx().wbooksById[d.id];
  if (!b?.fileId) return false;
  let plan;
  try { await drive.ensureToken(); plan = nextChapterTab(await drive.getDoc(b.fileId)); } catch (e) { toast('Не получилось открыть документ: ' + e.message); return false; }
  openSheet('Новая глава', `<label>Название вкладки<input name="t" value="${esc(d.chapter || plan.title)}" required autocomplete="off"></label>
    <p class="small muted" style="margin:6px 0 0">Появится отдельной вкладкой в Google Документе — сразу после последней главы — и откроется здесь, в редакторе.</p>`, async (fd) => {
    const title = String(fd.get('t') || '').trim();
    if (!title) return false;
    let tabId;
    try {
      const currentDoc=await drive.getDoc(b.fileId);
      if(findTab(currentDoc,title)){toast('Вкладка с таким названием уже есть');return false;}
      const {title:_,...where}=chapterTabPlacement(currentDoc,title);
      tabId=await drive.docAddTab(b.fileId,{title,...where});
    } catch (e) { toast('Google Документ не дал создать вкладку: ' + e.message); return false; }
    // Merge into the freshest catalogue, without replacing the book or its other fields.
    const current=app().ctx().wbooksById[b.id];
    if(!current||current.fileId!==b.fileId){toast('Глава создана в Google Документе. Обновите список книг.');return false;}
    const tabs=[...(current.tabs||[])];
    if(!tabs.some(t=>t.title===title)){
      const n=/^\s*глава\s+(\d+)/i.exec(title)?.[1];
      let k=-1;tabs.forEach((t,j)=>{if(/^\s*(пролог|глава)/i.test(t.title))k=j;});
      const before=n?tabs.findIndex(t=>Number(/^\s*глава\s+(\d+)/i.exec(t.title)?.[1])>Number(n)):-1;
      tabs.splice(before>=0?before:(k>=0?k+1:tabs.length),0,{title,...(tabId?{tabId}:{}),chars:0,bodyChars:0,counted:true});
      await app().store.patch('w_books',b.id,{tabs});
    }
    toast(`«${title}» создана`);
    app().go(`/ed/${b.id}/${encodeURIComponent(title)}`);
  }, { submitText: 'Создать' });
  return false;
};
acts['ed.resume'] = (d) => {
  const a = app();
  a.ui.lastWritingRequest = { bookId: d.id, title: d.chapter, tabId: d.tab || '' };
  a.go(d.to);
};
acts['ed.goto'] = (d) => { clearFind(); app().go(`/ed/${ed.bookId}/${encodeURIComponent(d.t)}`); };
acts['ed.back'] = (d) => { const to = app().ui.edBack; app().ui.edBack = ''; app().go(to || '/book/' + d.id); }; // из Легенды или Маркетинга — обратно туда
acts['ed.copyPreview'] = async () => {
  if (ed?.preview?.blocks && await copyRich(blocksText(ed.preview.blocks))) toast('Текст главы скопирован');
  return false;
};
acts['ed.reload'] = () => {
  const a = app(), b = ed && a.ctx().wbooksById[ed.bookId];
  if (!b || !['error', 'loading'].includes(ed.status)) return false;
  load(ed.key, b, ed.title, { authorize: true, resumeTab: ed.resumeTab });
  a.rerender();
  return false;
};
acts['ed.useDraft'] = () => {
  if (typeof ed?.draft?.html !== 'string') return false;
  const d = ed.draft, localOnly = ed.status !== 'ready';
  if (localOnly) ed = {...ed}; // поздний ответ Google не заменит открытый черновик
  if (!localOnly && (d.baseHtml !== ed.baseHtml || d.baseText !== ed.baseText)) {
    ed.conflict = { text: ed.baseText, html: ed.baseHtml };
  }
  Object.assign(ed, { html: d.html, baseHtml: d.baseHtml, baseText: d.baseText, baseRevision: d.baseRevision || '',
    tabId: d.tabId || ed.tabId || ed.preview?.tabId || '', draft: null, dirty: true, localOnly,
    status: 'ready', localSave: volatileDrafts.get(ed.key) === d ? 'failed' : 'saved' });
  if (localOnly) {
    ed.named = ed.preview?.named || {}; ed.base = ed.preview?.base || 12;
    ed.startChars = (d.text || '').replace(/\n/g, '').length;
  }
  app().rerender(); document.getElementById('ed')?.focus(); return false;
};
acts['ed.dropDraft'] = async () => {
  const current = ed;
  if (!current?.draft || !(await ask('Удалить черновик с этого устройства? Версия в Google не изменится.', 'Отбросить черновик'))) return false;
  if (ed === current) { draftBuffer.flush(); forgetDraft(current.key); current.draft = null; app().rerender(); }
  return false;
};
acts['ed.exportDraft'] = async () => {
  const current = ed, el = document.getElementById('ed');
  if (!current || (!current.draft && !el)) return false;
  const node = document.createElement('div');
  node.innerHTML = current.draft?.html ?? el.innerHTML;
  const html = blocksToHtml(htmlToBlocks(node), current.named, current.base);
  const title = esc(current.title), stamp = new Date().toISOString().slice(0, 16).replace(/:/g, '-');
  const filename = `${current.title.replace(/[\/:*?"<>|]+/g, '_')} — черновик ${stamp}.html`;
  if (await download(filename, `<!doctype html><meta charset="utf-8"><title>${title}</title><article>${html}</article>`, 'text/html')) {
    toast('Отдельная копия скачана. Google Документ не изменён.');
  }
  return false;
};
acts['ed.compare'] = () => {
  const el = document.getElementById('ed');
  if (!ed?.conflict || !el) return false;
  const local = blocksToHtml(htmlToBlocks(el), ed.named, ed.base);
  openSheet('Две версии главы', `<p>Google Документ не изменён. Скачайте отдельную копию, чтобы сохранить свой вариант.</p>
    <div class="ed-compare"><section><h3>Мой черновик</h3><div class="editor">${local}</div></section>
    <section><h3>Последняя прочитанная версия Google</h3><div class="editor">${ed.conflict.html}</div></section></div>
    <button type="button" class="primary" data-act="ed.exportDraft">Скачать отдельную копию</button>`, null);
  return false;
};
import { changes } from '../../../js/ui.js';
changes['ed.pick'] = (v) => app().go(`/ed/${ed.bookId}/${encodeURIComponent(v)}`);
changes['ed.auto'] = (v, el) => { setPref('auto', el.checked); toast(el.checked ? 'Автосохранение включено: через полминуты после правки' : 'Автосохранение выключено'); };
changes['ed.style'] = (v) => {
  const el = document.getElementById('ed');
  el?.focus(); snap(el, true);
  const tag = TAG[v] || 'p';
  for (const b of selectedBlocks()) {
    if (b.tagName.toLowerCase() === tag) continue;
    const nb = document.createElement(tag);
    for (const a of b.attributes) nb.setAttribute(a.name, a.value);
    // у заголовков — свой вид из стиля Документа: отступ первой строки обычного текста им не нужен
    nb.style.textIndent = tag === 'p' ? b.style.textIndent : '';
    nb.innerHTML = b.innerHTML;
    b.replaceWith(nb);
  }
  el?.dispatchEvent(new Event('input'));
};
// горячие клавиши: Ctrl+S — сохранить, Ctrl+F — найти, Esc — выйти из фокуса
document.addEventListener('keydown', (e) => {
  if (!document.getElementById('ed')) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); save(); }
  else if (mod && k === 'f') { e.preventDefault(); const f = document.getElementById('edfind'); if (f?.hidden) acts['ed.find'](); else document.getElementById('edq')?.focus(); }
  else if (mod && (k === 'z' || k === 'я') && e.target.id === 'ed') { e.preventDefault(); histGo(e.shiftKey ? 1 : -1); }
  else if (mod && (k === 'y' || k === 'н') && e.target.id === 'ed') { e.preventDefault(); histGo(1); }
  else if (mod && e.shiftKey && (k === 'e' || k === 'у') && e.target.id === 'ed') { e.preventDefault(); colorSel(); }
});
export const editorDirty = () => !!ed?.dirty;
export { ic };
// промты из Блокнота для главы: подставятся книга, Легенда, план и текст этой главы
acts['ed.prompts'] = (d) => {
  const b = window.__app.ctx().wbooksById[d.id]; if (!b) return false;
  openPrompts('chapter', b, { глава: d.t, 'текст главы': document.getElementById('ed')?.innerText.trim() || '' });
  return false;
};
