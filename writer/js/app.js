// Писательское приложение: книги (Google Диск), идеи, планер, маркетинг. Вход и база — общие с приложением доходов.
import { initAccent } from '../../js/accent.js';
import { keepNavDown } from '../../js/vvfix.js';
import { createStore, authErrorText } from '../../js/store.js';
import { autoDirectAccess } from '../../js/aidirect.js';
import { startAiAutoSync } from '../../js/ai-autosync.js';
import { startDriveMirror } from './ai-drive-report.js';
import { runOneoffs } from './oneoff.js';
import { autoPiracy } from './piracyscan.js';
import { autoMonthMail } from './monthmail.js';
import { autoNewBookDraft } from './newbookmail.js';
import { autoSend, autoServer } from './views/piracy.js';
import { installHandlers, esc, toast, acts, forms, watchForUpdates, keepPlace, tidyNums, ecoSwitch } from '../../js/ui.js';
import { todayISO, lastSaleDate, bookIdFor } from '../../js/calc.js';
import { writtenToday, writtenWeek } from './wcalc.js';
import * as drive from './drive.js';
import { ic } from '../../js/icons.js';
import { booksView, bookPage, refreshAll, refreshOne } from './views/books.js';
import { reviewsPage } from './views/reviews.js';
import { ideasView } from './views/ideas.js';
import { notebookView } from './views/notebook.js';
import { homeView } from './views/home.js';
import { planView, navToday } from './views/plan.js';
import { scheduleTodoist } from './tdsync.js';
import { syncFinish } from './sync.js';
import { siteDoneDue } from './sitecheck.js';
import { loadSite, loadSiteRaw, patchSiteBook, sameTitle } from '../../js/sitepub.js';
import { bookGenres } from './bookmeta.js';
import { CONTEST_NAV, cleanContestText, rawContestText, parseContest } from './wcalc.js';
import { marketingView, bookMarketing } from './views/marketing.js';
import { settingsView } from './views/settings.js';
import { linksView, linkPage } from './views/links.js';
import { blogEditor } from './views/blog.js';
import { socialView } from './views/social.js';
import { mySiteView } from './views/mysite.js';
import { houseNotesView, notesDirty } from './views/house-notes.js';
import { mailView, letterView, checkMailQueue } from './views/mail.js';
import { editorView, editorDirty } from './views/editor.js';
import { legendPage } from './views/legend.js';
import { cleanText, cleanedMsg } from '../../js/cleantext.js';

export const WCOLLS = ['w_books', 'w_ideas', 'w_contests', 'w_queue', 'w_waiting', 'w_media', 'w_links', 'w_goals', 'w_legver', 'w_reviews', 'w_promolinks', 'w_blog', 'w_piracy', 'w_notes', 'w_prompts'];
const store = createStore({ colls: [...WCOLLS, 'd_snap', 'sales', 'books', 'campaigns', 'reports', 'days', 'months'], localKey: 'authorWriter.v1' });
initAccent(store);
keepNavDown(); // iPhone: нижнее меню не «повисает» посреди экрана
const ui = { route: '/', planTab: 'books', ideaQ: '', ideaBook: '', ideaSt: 'open', ideaKind: '', ideaN: 50, openIdea: null, mSt: 'progress', mQ: '', mTab: 'texts', linkQ: '' };
keepPlace(ui, ['planTab', 'ideaBook', 'ideaSt', 'ideaKind', 'mSt', 'mTab', 'legTab']);
let theme = 'auto';
try { theme = localStorage.getItem('theme') || 'auto'; } catch { /* ок */ }

const app = {
  store, ui, drive,
  scheduleTodoist: () => scheduleTodoist(app, 500),
  get theme() { return theme; },
  setTheme(t) { theme = t; try { localStorage.setItem('theme', t); } catch { /* ок */ } applyTheme(); render(); },
  rerender: () => render(),
  go(path) { ui.route = path; if(path.startsWith('/ed/')) ui.studioFocus=decodeURIComponent(path.split('/')[2]||''); render(); window.scrollTo(0, 0); },
  ctx: () => getCtx(),
};
window.__app = app;
function applyTheme() { const r = document.documentElement; if (theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', theme); }

let cache = null, cacheKey = '';
function getCtx() {
  const d = store.data, today = todayISO();
  const key = [store.version || 0, today].join('|');
  if (cache && key === cacheKey) return cache;
  const rank = (x) => (x.status === 'done' ? 2 : x.status === 'idea' ? 1 : 0); // в процессе → идеи → завершённые
  const wbooks = [...d.w_books].sort((a, b) => rank(a) - rank(b) || (a.title || '').localeCompare(b.title || '', 'ru'));
  const incomeById = Object.fromEntries(d.books.map((b) => [b.id, b]));
  cache = {
    data: d, settings: d.settings, today, wbooks,
    wbooksById: Object.fromEntries(wbooks.map((b) => [b.id, b])),
    incomeBooks: d.books, incomeById,
    // книга доходов для книги-рукописи: выбранная вручную или совпадающая по названию
    incomeIdOf: (b) => b.incomeBookId || (incomeById[bookIdFor(b.title || '')] ? bookIdFor(b.title) : ''),
    writtenToday: wbooks.reduce((a, b) => a + writtenToday(b, today), 0),
    writtenWeek: wbooks.reduce((a, b) => a + writtenWeek(b, today), 0),
    dataEnd: (() => { const l = lastSaleDate(d.sales); return l && l < today ? l : today; })(),
  };
  cacheKey = key;
  return cache;
}

const TABS = [['/', 'house', 'Главная'], ['/books', 'books', 'Книги'], ['/ideas', 'ideas', 'Блокнот'], ['/plan', 'plan', 'Планер'], ['/marketing', 'marketing', 'Маркетинг'], ['/site', 'bear', 'Сайт']];
function route() {
  const [, a, b] = ('#' + (ui.route || '/')).split('/');
  if (a === 'book' && b) return { tab: '/books', view: (x) => bookPage(x, decodeURIComponent(b)) };
  if (a === 'reviews' && b) return { tab: '/books', view: (x) => reviewsPage(x, decodeURIComponent(b)) };
  if (a === 'legend' && b) return { tab: '/books', view: (x) => legendPage(x, decodeURIComponent(b)) };
  if (a === 'ed' && b) { const [, , bid, ...rest] = ('#' + ui.route).split('/'); return { tab: '/books', view: (x) => editorView(x, decodeURIComponent(bid), decodeURIComponent(rest.join('/'))) }; }
  // «Связи» живут в «Маркетинге» (вкладка «Связи»), на их месте в меню — «Сайт»
  if (a === 'link' && b) return { tab: '/marketing', view: (x) => linkPage(x, decodeURIComponent(b)) };
  if (a === 'blog' && b) return { tab: '/marketing', view: (x) => blogEditor(x, decodeURIComponent(b)) };
  if (a === 'marketing') return { tab: '/marketing', view: (x) => marketingView(x, b || 'books') };
  if (a === 'mk' && b) return { tab: '/marketing', view: (x) => bookMarketing(x, decodeURIComponent(b)) };
  // «Сайт»: Обзор · Почта (письмо — свой экран-редактор)
  if (a === 'site' && b === 'notes') return { tab: '/site', view: houseNotesView };
  if (a === 'site' && b === 'mail') return { tab: '/site', view: mailView };
  if (a === 'site' && b === 'letter') return { tab: '/site', view: letterView };
  // «Блокнот»: Заметки · Идеи · Промты
  if (a === 'ideas') return { tab: '/ideas', view: (x) => notebookView(x, b) };
  const map = { '': homeView, books: booksView, ideas: ideasView, plan: planView, links: (x) => marketingView(x, 'links'), social: socialView, site: mySiteView, mysite: mySiteView, settings: settingsView };
  return { tab: a === 'social' || a === 'links' ? '/marketing' : a === 'mysite' ? '/site' : '/' + (a || ''), view: map[a || ''] || homeView };
}

function authScreen() {
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Мастерская</h1><p class="muted">Вход тот же, что в приложении доходов: ваша почта и пароль.</p>
  <form data-form="auth"><label for="em">Электронная почта</label><input id="em" name="email" type="email" autocomplete="email" required>
  <label for="pw">Пароль</label><input id="pw" name="pw" type="password" autocomplete="current-password" required minlength="6">
  <p id="authErr" class="down small" role="alert"></p>
  <div class="row"><button class="primary" type="submit" name="mode" value="in">Войти</button></div>
  <p><button type="button" class="link" data-act="auth.reset">Забыли пароль?</button></p></form></div>`;
}
forms.auth = async (fd) => {
  const err = document.getElementById('authErr'); err.textContent = '';
  try { await store.signIn(fd.get('email').trim(), fd.get('pw')); } catch (x) { err.textContent = authErrorText(x); }
};
acts['auth.reset'] = async () => {
  const email = (document.getElementById('em').value || '').trim();
  if (!email) { toast('Впишите адрес почты и нажмите ещё раз'); return; }
  try { await store.reset(email); toast('Письмо для смены пароля отправлено'); } catch (x) { toast(authErrorText(x)); }
};

let afterFn = null;
function render() {
  if (!store.user) { authScreen(); return; }
  const { tab, view } = route();
  const c = getCtx();
  let r;
  document.documentElement.classList.toggle('on-ed', ui.route.startsWith('/ed/')); // в редакторе нижнее меню прячем
  if (!ui.route.startsWith('/ed/') && document.documentElement.classList.contains('ed-focus')) { document.documentElement.classList.remove('ed-focus'); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); }
  try { r = view(app) || { html: '' }; } catch (e) { console.error(e); r = { html: `<div class="card"><p>Ошибка экрана: ${esc(e.message)}</p></div>` }; }
  const sync = store.mode === 'local' ? '' : store.sync === 'pending' ? 'сохраняется…' : store.sync === 'error' ? 'ошибка синхронизации' : navigator.onLine ? 'всё сохранено' : 'нет сети';
  document.getElementById('app').innerHTML = `${store.mode === 'local' ? '<div class="demo">Пробный режим: данные только в этом браузере.</div>' : ''}
  <div class="top"><div><h1>Мастерская</h1><small>${esc(c.settings.pseudonym)}${sync ? ' · ' + sync : ''}</small></div>
  <div class="row">${ecoSwitch('writer')}
    <a class="btn top-shortcut" href="https://codex-freitag-aitunnel.freitag-ai-test.pages.dev/ai/" target="_blank" rel="noopener" aria-label="Открыть Freitag AI" title="Freitag AI">${ic('bear')}</a>
    <button data-act="go" data-to="/settings" aria-label="Настройки" title="Настройки">${ic('settings')}</button>
    <button data-act="theme.toggle" aria-label="Тема" title="Тема">${ic(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'auto')}</button>
  </div></div>
  <main>${ui.route.startsWith('/ed/') || ui.route.startsWith('/blog/') || ui.route.startsWith('/site/letter') || ui.route.startsWith('/site/notes') ? r.html : tidyNums(r.html)}</main>
  <nav class="tabs">${TABS.map(([h, i, t]) => `<a href="#" data-act="go" data-to="${h}" class="${tab === h ? 'on' : ''}" title="${t}"><b>${ic(i)}</b><span class="nl">${t}</span></a>`).join('')}${wide() && tab !== '/' && tab !== '/plan' ? (() => { try { return tidyNums(navToday(c)); } catch (e) { console.error(e); return ''; } })() : ''}<button class="nav-toggle" data-act="nav.mini" aria-label="Свернуть или развернуть меню" title="Свернуть меню">${ic('chevron')}</button></nav>`;
  afterFn = r.after || null;
  afterFn?.();
}
acts.go = (d) => { ui.route = d.to; if(d.to.startsWith('/ed/')) ui.studioFocus=decodeURIComponent(d.to.split('/')[2]||''); window.scrollTo(0, 0); };
// широкий экран: меню слева, колонка «Сегодня» справа
const wide = () => window.matchMedia('(min-width: 1180px)').matches;
let rt, wasWide = wide(); window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (wide() !== wasWide) { wasWide = wide(); render(); } else afterFn?.(); }, 150); });
acts['theme.toggle'] = () => app.setTheme({ auto: 'light', light: 'dark', dark: 'auto' }[theme]);

let pending = false;
function safeRender() {
  // Оба текстовых редактора нельзя перерисовывать из-за фоновой синхронизации:
  // иначе теряются несохраненный ввод, фокус и позиция курсора.
  // «Сегодня» в боковом меню можно обновить отдельно.
  if ((ui.route.startsWith('/ed/') && document.getElementById('ed')) ||
      (ui.route.startsWith('/blog/') && document.getElementById('blogBody'))) {
    const nt = document.querySelector('.nav-day');
    if (nt) try { nt.outerHTML = navToday(getCtx()); } catch (e) { console.error(e); }
    return;
  }
  const ae = document.activeElement;
  if (ae && ae.closest?.('main') && (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable)) { pending = true; return; }
  render();
}
document.addEventListener('focusout', () => { if (pending) setTimeout(() => { const a = document.activeElement; if (!a?.closest?.('main') || !(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) { pending = false; render(); } }, 150); });
window.addEventListener('online', render); window.addEventListener('offline', render);

installHandlers(() => render());
// пока открыт редактор главы или правка не сохранена — новая версия приложения не перезагружает страницу
window.__keepPage = () => (/^\/ed\//.test(app.ui?.route || '') && !!document.getElementById('ed')) || editorDirty() || notesDirty();
watchForUpdates({ pollMs: 15000 });
try { sessionStorage.removeItem('staleReload'); } catch { /* нет доступа к памяти браузера */ }
applyTheme();
// меню слева на компьютере: свёрнутое (только иконки) или полное — запоминаем
try { document.documentElement.classList.toggle('nav-mini', localStorage.getItem('navMini') === '1'); } catch { /* ок */ }
acts['nav.mini'] = () => { const on = document.documentElement.classList.toggle('nav-mini'); try { localStorage.setItem('navMini', on ? '1' : '0'); } catch { /* ок */ } setTimeout(() => window.dispatchEvent(new Event('resize')), 300); };
// изменения базы — одной перерисовкой за кадр (сохранение заметки, Todoist и т. п. приходят пачкой)
let renderQueued = false;
store.subscribe(() => { if (!renderQueued) { renderQueued = true; requestAnimationFrame(() => { renderQueued = false; safeRender(); }); } scheduleTodoist(app); });
// фоновые проверки (конкурсы, сайт, пираты…) — не на каждое сохранение, а когда изменения затихли на 0,6 с
const quiet = (fn, ms = 600) => { let t; return () => { clearTimeout(t); t = setTimeout(() => { try { const r = fn(); if (r && r.catch) r.catch(() => {}); } catch (e) { console.error(e); } }, ms); }; };
startAiAutoSync(store, ['marketing', 'income']);
startDriveMirror(store);
// конкурсы, разобранные старой версией: один раз разбираем условия заново (даты, объём, имя файла); название не трогаем, если оно не «Литнет» и т. п.
const CONTEST_PV = 3;
let reparsing = false;
async function reparseContests() {
  if (reparsing) return;
  const old = (store.data.w_contests || []).filter((x) => x.conditions && (x.pv || 0) < CONTEST_PV && !rawContestText(x.conditions));
  // имя с кнопки («Участвовать») или фраза из условий («2 победителя получат: …») — исправляем по условиям и адресу
  const odd = (n) => CONTEST_NAV.test(n) || /:/.test(n) || /^\d/.test(n) || n.length > 70;
  const badName = (store.data.w_contests || []).filter((x) => x.conditions && (x.pv || 0) >= CONTEST_PV && odd(String(x.name || '').trim()));
  const raw = (store.data.w_contests || []).filter((x) => rawContestText(x.conditions));
  if (!old.length && !badName.length && !raw.length) return;
  reparsing = true;
  try {
    // страница была сохранена «сырой» (служебные строки, меню сайта) — чистим; название и пустые поля — из чистого текста
    for (const x of raw) {
      const conditions = cleanContestText(x.conditions), r = parseContest(conditions, x.url || '', todayISO()), patch = { conditions };
      if (r.name && (odd(String(x.name || '').trim()) || !x.name)) patch.name = r.name;
      for (const k of ['start', 'end', 'results', 'genres', 'minChars', 'maxChars', 'unit', 'startChars', 'volNote', 'fileTpl', 'chapters', 'formats']) if (r[k] != null && r[k] !== '' && (x[k] == null || x[k] === '')) patch[k] = r[k];
      await store.put('w_contests', { ...x, ...patch });
    }
    for (const x of badName.filter((y) => !raw.includes(y))) { const nm = parseContest(x.conditions, x.url || '', todayISO()).name; if (nm && !odd(nm) && nm !== x.name) await store.put('w_contests', { ...x, name: nm }); }
    for (const x of old) {
      const r = parseContest(x.conditions, x.url || '', todayISO()), keep = {};
      if (x.name && !CONTEST_NAV.test(x.name.trim()) && !/:/.test(x.name)) keep.name = x.name;
      const clean = { ...x };
      for (const k of ['minChars', 'maxChars', 'startChars', 'unit', 'volNote', 'fileTpl', 'chapters', 'formats']) delete clean[k];
      if (x.newOnly) delete r.newOnly; // отмечено вручную — оставляем
      await store.put('w_contests', { ...clean, ...r, ...keep, pv: CONTEST_PV });
    }
  } finally { reparsing = false; }
}
store.subscribe(quiet(() => reparseContests()));
// дописанные книги: событие «Завершение» в «Доходах» — в день выхода последней главы (переносится само, если график сдвинулся)
let finSync = false;
store.subscribe(quiet(async () => {
  if (finSync || !store.data.w_books?.length || !store.data.days) return;
  finSync = true;
  try { const c = getCtx(); for (const b of store.data.w_books) if (b.status === 'done') await syncFinish(c, b); } catch { /* в следующий раз */ } finally { finSync = false; }
}));
// дописанная книга: в день выхода последней главы на сайте сама ставится «Завершена» (раз в день проверяем; нужен вход владелицы)
let siteDoneDay = '';
store.subscribe(quiet(async () => {
  const books = store.data.w_books;
  if (!books?.length) return;
  const t = todayISO();
  if (siteDoneDay === t || !books.some((b) => b.status === 'done' && !b.siteDoneAt)) return;
  const u = store.auth?.currentUser, local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!u && !local) return;
  siteDoneDay = t;
  try {
    for (const b of siteDoneDue(books, await loadSite(), t)) {
      await patchSiteBook(b.title, { status: 'done' }, u ? await u.getIdToken() : '');
      await store.patch('w_books', b.id, { siteDoneAt: t });
      toast(`На сайте «${b.title.replace(/\*/g, '')}» теперь «Завершена»`);
    }
  } catch { /* при следующем открытии */ }
}));
// жанры книг — сами на сайт (Мастерская → книга → жанры → админка сайта, поле «Жанр»); только когда что-то поменялось
let genreKey = '';
store.subscribe(quiet(async () => {
  const books = store.data.w_books;
  if (!books?.length) return;
  // вместе с жанром — то, что на сайте ещё пусто: тропы, аннотация (вкладка Документа) и крючок (Легенда). Заполненное на сайте не трогаем
  const want = books.filter((b) => !b.archived && b.status !== 'idea' && (bookGenres(b).length || (b.tags || []).length || b.svc?.annotation || b.legend?.idea?.logline))
    .map((b) => [b.title, bookGenres(b).join(' · '), (b.tags || []).join(', '), String(b.svc?.annotation || '').trim(), String(b.legend?.idea?.logline || '').trim()]);
  const key = JSON.stringify(want);
  if (!want.length || key === genreKey) return;
  const u = store.auth?.currentUser, local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!u && !local) return;
  genreKey = key;
  try {
    const site = await loadSiteRaw();
    for (const [title, g, tags, ann, hook] of want) {
      const sb = (site?.books || []).find((x) => sameTitle(x.title, title));
      if (!sb) continue;
      const patch = {};
      if (g && String(sb.genre || '') !== g) patch.genre = g;
      if (tags && !String(sb.tags || '').trim()) patch.tags = tags;
      if (ann && !String(sb.ann || '').trim()) patch.ann = ann;
      if (hook && !String(sb.tagline || '').trim()) patch.tagline = hook;
      if (Object.keys(patch).length) await patchSiteBook(title, patch, u ? await u.getIdToken() : '');
    }
  } catch { /* при следующем изменении */ }
}));
// вернулась в приложение — подтягиваем свежие задачи из Todoist
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleTodoist(app, 800, { pull: true }); });
// вставка в любое поле Мастерской — без невидимых символов из чатов и сайтов (редактор главы чистит сам)
document.addEventListener('paste', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|url|)$/.test(el.type)))) return;
  const x = cleanText(e.clipboardData?.getData('text/plain') || '');
  if (!x.n) return;
  e.preventDefault();
  document.execCommand('insertText', false, x.text);
  toast(cleanedMsg(x.n));
});
setInterval(() => { if (document.visibilityState === 'visible') scheduleTodoist(app, 1000, { pull: true }); }, 3 * 60000); // и раз в 3 минуты, пока приложение открыто
// время отложенного письма прошло — сверяемся с сервисом писем: ушло — в Планере галочкой «отправлено»
setInterval(() => { if (document.visibilityState === 'visible') checkMailQueue(); }, 60e3);
drive.preload().catch(() => {});
let autoRefreshed = false;
store.subscribe(quiet(() => { autoDirectAccess(store); runOneoffs(app); autoPiracy(app, autoSend); autoServer(app); autoMonthMail(app); autoNewBookDraft(app); }));
store.init().then(() => {
  render();
  autoDirectAccess(store);
  scheduleTodoist(app, 2500, { pull: true });
  // при открытии один раз обновляем знаки книг, если Диск подключён
  const tryRefresh = () => {
    if (autoRefreshed || !store.user || !drive.hasFreshToken() || !store.data.w_books.length) return;
    autoRefreshed = true;
    refreshAll(app, { quiet: true }).catch(() => {});
  };
  store.subscribe(tryRefresh); tryRefresh();
  setTimeout(checkMailQueue, 3000);
  // Активная книга проверяется независимо от общего обхода. Только при видимой вкладке
  // и действующем доступе Google; редактор главы не конкурирует с общим фоновым обновлением.
  const activeBook = () => {
    const m = /^\/book\/([^/]+)$/.exec(ui.route || '');
    return m ? store.data.w_books.find(x => x.id === decodeURIComponent(m[1])) : null;
  };
  const activeRequests = new Map();
  const updateActiveBook = async () => {
    const b = activeBook();
    if (!store.user || !b?.fileId || document.visibilityState !== 'visible') return;
    const setStatus = (text) => {
      if (activeBook()?.id === b.id) {
        const el = document.querySelector('[data-drive-sync-status]');
        if (el) el.textContent = text;
      }
    };
    if (!drive.hasFreshToken()) { setStatus('Доступ Google истёк · нажмите ↻ · '); return; }
    if (!navigator.onLine || activeRequests.has(b.id)) return;
    const request = refreshOne(app, b);
    activeRequests.set(b.id, request);
    try { await request; setStatus(''); }
    catch (e) { setStatus('Не обновилось · нажмите ↻ · '); console.warn('Обновление книги:', e); }
    finally { if (activeRequests.get(b.id) === request) activeRequests.delete(b.id); }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (activeBook()) updateActiveBook();
    else if (!/^\/(?:ed|blog)\//.test(ui.route || '') && drive.hasFreshToken()) refreshAll(app, { quiet: true }).catch(() => {});
  });
  setInterval(updateActiveBook, 30000);
  updateActiveBook();
  window.addEventListener('online', updateActiveBook);
  // При открытии книги восстанавливаем доступ прямо в пользовательском нажатии.
  document.addEventListener('click', (e) => {
    const to = e.target.closest?.('[data-to^="/book/"]')?.dataset.to;
    const b = to && store.data.w_books.find(x => x.id === decodeURIComponent(to.slice(6)));
    if (!b?.fileId || !drive.isConnected()) return;
    (drive.hasFreshToken() ? Promise.resolve() : drive.ensureToken())
      .then(() => setTimeout(updateActiveBook, 0)).catch(e => console.warn('Доступ Google:', e));
  }, true);
}).catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Не удалось запустить</h1><p>${esc(e.message || e)}</p></div>`;
});
