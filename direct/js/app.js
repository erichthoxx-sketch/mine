// Приложение «Директ»: контроль рекламы книг в Яндекс Директе — состояние кампаний, деньги и окупаемость,
// запросы, минус-фразы, площадки, сайт. Вход и база — общие с «Доходами» и «Мастерской».
import { createStore, authErrorText } from '../../js/store.js';
import { syncDirectAccessQuiet, autoDirectAccess } from '../../js/aidirect.js';
import { startAiAutoSync } from '../../js/ai-autosync.js';
import { autoCohorts } from '../../js/cohorts.js';
import { initAccent } from '../../js/accent.js';
import { keepNavDown } from '../../js/vvfix.js';
import { installHandlers, esc, toast, acts, forms, watchForUpdates, keepPlace, tidyNums, ecoSwitch } from '../../js/ui.js';
import { todayISO } from '../../js/calc.js';
import { ic } from '../../js/icons.js';
import { takeTokenFromUrl, OUTAGE_TEXT } from './api.js';
import { refresh, refreshMetrika, refreshSite } from './sync.js';
import { syncCampaignPromos } from './campaign-promo.js';
import { campaignBudgetText } from './campaign-budget.js';
import { refreshIdentity, sameAccount, retryChangedConnection } from './refresh-identity.js';
import { demo, snap, demoLog } from './demo.js';
import { navSide } from './views/navside.js';
import { booksAdsView, bookAdView } from './views/bookads.js';
import { launchView } from './views/launch.js';
import { experimentsView } from './views/experiments.js';
import { qualityView } from './views/quality.js';
import { litnetView } from './views/litnet.js';
import { keywordsView } from './views/keywords.js';
import { competitorsView } from './views/competitors.js';
import { autoSyncKeywordLibrary } from './key-sync.js';
import { campaignView } from './views/campaign.js';
import './views/learn.js'; // «Разбор» кампании (auditItemsHtml) — сам раздел «Учёба» убран
import { resolvedLaunches, goalSwitch } from './views/launchctx.js';
import { syncWatch } from './watch.js';
import { pultView, pultModel } from './views/pult.js';
import { weekView } from './views/week.js';
import { hooksView } from './views/hooks.js';
import { marketView } from './views/market.js';
import { autoMarket } from './marketscan.js';
import { autoMarketIntel } from './marketnews.js';
import { autoMarketMail } from './marketmail.js';
import { rub } from '../../js/format.js';
import { moneyView } from './views/money.js';
import { siteView } from './views/siteads.js';
import { analyticsView } from './views/analytics.js';
import { aiView } from './views/ai.js';
import { logView } from './views/log.js';
import { settingsView } from './views/settings.js';

const store = createStore({ colls: ['d_snap', 'd_log', 'd_tests', 'd_keywords', 'd_kw_bindings', 'd_competitors', 'w_promolinks', 'w_piracy', 'w_books', 'w_links', 'campaigns', 'reports', 'books', 'days', 'sales'], localKey: 'authorDirect.v1' });
initAccent(store);
keepNavDown(); // iPhone: нижнее меню не «повисает» посреди экрана // цвет акцентов — общий для всех приложений (выбирается в Мастерской)
const campaignRoute = /^#(\/c\/\d+)$/.exec(window.location.hash || '')?.[1];
const ui = { route: campaignRoute || '/', cTab: 'queries', lTab: '', lesson: '', demo: false, busy: '', kwBook: '', kwFilter: 'all' };
keepPlace(ui, ['cTab', 'lTab', 'bTab', 'demo', 'kwBook', 'kwFilter']);
let theme = 'auto';
try { theme = localStorage.getItem('theme') || 'auto'; } catch { /* ок */ }

const app = {
  store, ui,
  get theme() { return theme; },
  setTheme(t) { theme = t; try { localStorage.setItem('theme', t); } catch { /* ок */ } applyTheme(); render(); },
  rerender: () => render(),
  go(path) { ui.route = path; render(); window.scrollTo(0, 0); },
  ctx: () => ({ data: store.data, settings: store.data.settings, today: todayISO() }),
  snap: (id) => snap(app, id),
};
window.__app = app;
function applyTheme() { const r = document.documentElement; if (theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', theme); }

// Пример включён, пока Директ не подключён (и всегда в пробном режиме на компьютере разработчика)
async function syncDemo() {
  const on = !store.data.settings.directToken && (store.mode === 'local' || ui.demo);
  if (on && !demo.on) { demo.on = true; demo.log = demoLog(todayISO()); await refresh(app); } else if (!on && demo.on) { demo.on = false; demo.docs = {}; }
}

// Загрузить свежие данные из Директа (кнопка «Обновить» и раз в 30 минут при открытии)
let retryT = null;
export async function reload({ quiet = false } = {}) {
  if (ui.busy) return;
  ui.busy = 'Загружаю…'; render();
  // последняя ошибка загрузки хранится в настройках — по ней «Настройка шаг за шагом» подсказывает, что не так
  const d = () => store.data.settings.direct || {};
  const pullMetrika = async () => {
    try { await refreshMetrika(app,{forceDetails:!quiet}); }
    catch(e){console.warn(e);return e;}
    return null;
  };
  let metrikaJob;
  try {
    const pull = async () => {
      const identity=refreshIdentity(app);
      const read=()=>refresh(app,{forceDetails:!quiet,onStep:t=>{ui.busy=t;render();}});
      metrikaJob=pullMetrika();
      await retryChangedConnection(read,()=>sameAccount(identity,refreshIdentity(app)),()=>{ui.busy='Повторная проверка подключения…';render();});
      if(!demo.on)await syncCampaignPromos(app).catch(e=>console.warn('UTM registry:',e));
    };
    if (store.user?.uid && navigator.locks) {
      const ran = await navigator.locks.request('direct-refresh:' + store.user.uid, { ifAvailable: true }, async (lock) => {
        if (!lock) return false;
        await pull();
        return true;
      });
      if (!ran) { ui.busy = ''; render(); return; }
    } else await pull();
    if (d().lastError && !demo.on) await store.saveSettings({ direct: { ...d(), lastError: null } });
    // идут ли кампании — чтобы Планер Мастерской по понедельникам звал на «Разбор недели»
    const liveNow = (app.snap('main')?.campaigns || []).some((x) => x.state === 'ON' && x.status === 'ACCEPTED'), t0 = todayISO();
    if (!demo.on && !d().sandbox && liveNow && d().liveOn !== t0) await store.saveSettings({ direct: { ...d(), liveOn: t0 } });
    if (!d().sandbox) syncWatch(app).catch(() => {}); // задание круглосуточному сторожу (если включён)
    if (!quiet) toast(app.snap('stats')?.incomeError ? 'Директ обновлён. Расход пока не передан в «Доходы».' : 'Данные обновлены');
  } catch (e) {
    console.error(e);
    // при ограничении по частоте повторяем позже, не заставляя владелицу вручную обновлять страницу
    toast(e.rateLimited ? 'Яндекс ограничил частоту запросов. Приложение попробует снова само.' : e.transient ? OUTAGE_TEXT : e.message || String(e));
    if (e.transient) { clearTimeout(retryT); retryT = setTimeout(() => reload({ quiet: true }), 15 * 60000); }
    if (!demo.on) await store.saveSettings({ direct: { ...d(), lastError: { code: e.code || null, text: e.message || String(e), transient: !!e.transient, at: new Date().toISOString() } } }).catch(() => {});
  }
  // Primary Metrika refresh ran independently; do not mark it fresh on failure.
  try {
    ui.busy='Метрика…';render();
    const e=await (metrikaJob||pullMetrika());
    if(!demo.on && (e||d().metrikaError)) await store.saveSettings({direct:{...d(),metrikaError:e?e.message||String(e):''}});
  } catch(e){console.warn(e);}
  // сайт автора — свой счётчик; ошибка здесь не мешает остальному
  try { await refreshSite(app); } catch (e) { console.warn('Сайт:', e); }
  finally { ui.busy = ''; render(); autoSyncKeywordLibrary(app).catch(e=>console.warn('Keyword library sync:',e)); }
}
app.reload = reload;
acts['d.reload'] = () => { reload(); return false; };

// Четыре раздела (10.11.2026, владелица: «максимум аналитики, полезных действий и контроля за кампаниями и их прибыльностью»):
// Пульт (что требует внимания + карточка на кампанию), Кампания, Деньги, Сайт. Остальные экраны открываются изнутри.
const TABS = [['/', 'gauge', 'Пульт'], ['/c', 'trend', 'Кампания'], ['/money', 'coins', 'Деньги'], ['/site', 'bear', 'Сайт'], ['/market', 'globe', 'Рынок']];
const TAB_OF = { launch: '/', week: '/', hooks: '/', quality: '/c', experiments: '/c', ai: '/', log: '/c', settings: '/', litnet: '/', an: '/', book: '/', books: '/', keywords: '/', competitors: '/' };
// «Кампания» без номера: одна идущая — сразу она, несколько — выбор
function campaignsView(x) {
  const camps = (x.snap('main')?.campaigns || []).filter((k) => k.state !== 'ARCHIVED');
  if (camps.length === 1) return campaignView(x, camps[0].id);
  if (!camps.length) return pultView(x);
  const rows = pultModel(x).rows;
  return { html: `<div class="card"><h2>Кампании</h2><div class="list">${rows.map((r) => `<a class="item" href="#" data-act="go" data-to="/c/${r.camp.id}"><div class="row between"><b>${esc(r.book?.title ? `«${r.book.title}»` : r.camp.name)}</b><span class="small muted">${esc(r.st.text)}</span></div>
    <div class="small muted">${[r.book?.title ? r.camp.name : '', campaignBudgetText(r.camp), r.econ.d30.cost ? `за 30 дней ${rub(r.econ.d30.cost, 0)}` : '', r.econ.lib30 ? `в библиотеку ${r.econ.lib30}` : ''].filter(Boolean).map(esc).join(' · ')}</div></a>`).join('')}</div></div>` };
}
function route() {
  const [, a, b] = ('#' + (ui.route || '/')).split('/');
  if (a === 'c' && b) return { tab: '/c', view: (x) => campaignView(x, Number(decodeURIComponent(b))) };
  if (a === 'book' && b) return { tab: '/', view: (x) => bookAdView(x, decodeURIComponent(b)) };
  if (a === 'launch' && b) return { tab: '/', view: (x) => launchView(x, decodeURIComponent(b)) };
  if (a === 'an' && b === 'site') return { tab: '/site', view: siteView }; // старая ссылка «Статистика» из Мастерской
  const map = { books: booksAdsView, '': pultView, c: campaignsView, money: moneyView, site: siteView, launch: launchView, quality: qualityView, experiments: experimentsView, week: weekView, hooks: hooksView, market: marketView, litnet: litnetView, keywords: keywordsView, competitors: competitorsView, an: analyticsView, ai: aiView, log: logView, settings: settingsView };
  return { tab: TAB_OF[a] || '/' + (a || ''), view: map[a || ''] || pultView };
}

function authScreen() {
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Директ</h1><p class="muted">Вход тот же, что в «Доходах»: ваша почта и пароль.</p>
  <form data-form="auth"><label for="em">Электронная почта</label><input id="em" name="email" type="email" autocomplete="email" required>
  <label for="pw">Пароль</label><input id="pw" name="pw" type="password" autocomplete="current-password" required minlength="6">
  <p id="authErr" class="down small" role="alert"></p>
  <div class="row"><button class="primary" type="submit">Войти</button></div></form></div>`;
}
forms.auth = async (fd) => {
  const err = document.getElementById('authErr'); err.textContent = '';
  try { await store.signIn(fd.get('email').trim(), fd.get('pw')); } catch (x) { err.textContent = authErrorText(x); }
};

let afterFn = null;
function render() {
  if (!store.user) { authScreen(); return; }
  const { tab, view } = route();
  const c = app.ctx();
  let r;
  try { r = view(app) || { html: '' }; } catch (e) { console.error(e); r = { html: `<div class="card"><p>Ошибка экрана: ${esc(e.message)}</p></div>` }; }
  const main = app.snap('main');
  const sub = demo.on ? 'пример данных' : ui.busy ? ui.busy : main?.at ? 'обновлено ' + new Date(main.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'не подключён';
  document.getElementById('app').innerHTML = `${store.mode === 'local' ? '<div class="demo">Пробный режим: данные только в этом браузере.</div>' : ''}
  <div class="top"><div><h1>Директ</h1><small>${esc(c.settings.pseudonym)} · ${esc(sub)}${c.settings.direct?.sandbox && !demo.on ? ' · песочница' : ''}</small></div>
  <div class="row">${ecoSwitch('direct')}${!demo.on && c.settings.directToken ? `<button data-act="d.reload" aria-label="Обновить" title="Обновить данные"${ui.busy ? ' disabled' : ''}>${ic('refresh')}</button>` : ''}<button data-act="go" data-to="/settings" aria-label="Настройки" title="Настройки">${ic('settings')}</button><button data-act="theme.toggle" aria-label="Тема" title="Тема">${ic(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'auto')}</button></div></div>
  <main>${tidyNums(r.html)}</main>
  <nav class="tabs">${TABS.map(([h, i, t]) => `<a href="#" data-act="go" data-to="${h}" class="${tab === h ? 'on' : ''}" title="${t}"><b>${ic(i)}</b><span class="nl">${t}</span></a>`).join('')}${navSide(app)}<button class="nav-toggle" data-act="nav.mini" aria-label="Свернуть или развернуть меню" title="Свернуть меню">${ic('chevron')}</button></nav>`;
  afterFn = r.after || null;
  afterFn?.();
}
acts.go = (d) => { ui.route = d.to; window.scrollTo(0, 0); };
acts['theme.toggle'] = () => app.setTheme({ auto: 'light', light: 'dark', dark: 'auto' }[theme]);
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => afterFn?.(), 150); });

let pending = false;
function safeRender() {
  const ae = document.activeElement;
  if (ae && ae.closest?.('main') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { pending = true; return; }
  render();
}
document.addEventListener('focusout', () => { if (pending) setTimeout(() => { const a = document.activeElement; if (!a?.closest?.('main') || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { pending = false; render(); } }, 150); });

installHandlers(() => render());
watchForUpdates();
try { sessionStorage.removeItem('staleReload'); } catch { /* ок */ }
applyTheme();
try { document.documentElement.classList.toggle('nav-mini', localStorage.getItem('navMini') === '1'); } catch { /* ок */ }
acts['nav.mini'] = () => { const on = document.documentElement.classList.toggle('nav-mini'); try { localStorage.setItem('navMini', on ? '1' : '0'); } catch { /* ок */ } };

// Вернулись со страницы входа Яндекса: ключ — в адресе страницы, сохраняем после входа в базу
// (если вход в приложение ещё не выполнен — ключ ждёт в памяти вкладки)
const fromYandex = takeTokenFromUrl();
if (fromYandex) {
  ui.route = '/settings';
  if (fromYandex.error) setTimeout(() => toast('Яндекс не дал доступ: ' + fromYandex.error), 500);
  else try { sessionStorage.setItem('dTok', JSON.stringify(fromYandex)); } catch { /* ок */ }
}
let saving = false;
async function savePendingToken() {
  let t = null;
  try { t = JSON.parse(sessionStorage.getItem('dTok') || 'null'); } catch { /* ок */ }
  if (!t?.token || !store.user || saving) return;
  saving = true;
  try {
    await store.saveSettings({ directToken: t.token, directTokenExp: t.exp });
    syncDirectAccessQuiet(store, { ...app.ctx().settings, directToken: t.token, directTokenExp: t.exp });
    try { sessionStorage.removeItem('dTok'); } catch { /* ок */ }
    ui.demo = false; toast('Директ подключён'); reload({ quiet: true });
  } finally { saving = false; }
}

// перерисовка — одна за кадр; фоновые задачи (рынок, когорты, доступ) — когда изменения затихли на 0,6 с, а не на каждую запись
let renderQueued = false, bgT = null;
store.subscribe(() => {
  if (!renderQueued) { renderQueued = true; requestAnimationFrame(() => { renderQueued = false; safeRender(); }); }
  syncDemo().catch(console.error); savePendingToken().catch(console.error);
  clearTimeout(bgT); bgT = setTimeout(() => { try { autoDirectAccess(store); autoCohorts(store).catch(console.warn); autoMarket(app); autoMarketIntel(app); autoMarketMail(app); } catch (e) { console.error(e); } }, 600);
});
startAiAutoSync(store, ['income', 'direct']);
store.init().then(async () => {
  await savePendingToken();
  await syncDemo();
  render();
  // свежие данные — сами: при открытии и раз в 15 минут, пока приложение открыто (и при возвращении во вкладку)
  const stale = () => { const st=app.snap('stats')||{}, at=st.at, mk=app.snap('mk')?.at, needMk=!!store.data.settings.direct?.metrika?.counterId; return !at || st.spendTo!==todayISO() || Date.now()-Date.parse(at)>15*60000 || (needMk&&(!mk||Date.now()-Date.parse(mk)>15*60000||!st.mAt||Date.now()-Date.parse(st.mAt)>15*60000)); };
  const tick = () => { if (store.data.settings.directToken && !demo.on && document.visibilityState === 'visible' && stale()) reload({ quiet: true }); };
  tick();
  setInterval(tick, 60000);
  setInterval(()=>{if(document.visibilityState==='visible')autoCohorts(store).catch(console.warn);},60000);
  document.addEventListener('visibilitychange', tick);
}).catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Не удалось запустить</h1><p>${esc(e.message || e)}</p></div>`;
});
