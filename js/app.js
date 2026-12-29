// Запуск приложения: вход, маршруты, общий контекст расчётов.
import { initAccent } from './accent.js';
import { keepNavDown } from './vvfix.js';
import { createStore, authErrorText, firebaseConfigured } from './store.js';
import { startAiAutoSync } from './ai-autosync.js';
import { installHandlers, esc, toast, acts, forms, changes, watchForUpdates, keepPlace, tidyNums, ecoSwitch } from './ui.js';
import {
  todayISO, incomeSeries, firstKnownDate, lastSaleDate, movingAverage, spendByMonthChannel, litnetDiscounts, monthFinance, monthSpendForecast, litnetPaymentsByMonth, litnetMoneyByMonth, litnetDiscountBase, monthKey,
  outageSet, classifyIncomeCampaigns,
} from './calc.js';
import { fmtDate } from './format.js';
import { financialLedger, financialReconcile } from './sales-integrity.js';
import { COLLECTIONS } from './parse.js';
import { ic } from './icons.js';
import { home } from './views/home.js';
import { day } from './views/day.js';
import { books, bookPage } from './views/books.js';
import { ads, adPage } from './views/ads.js';
import { money } from './views/money.js';
import { data } from './views/data.js';
import { sideIncome } from './views/side.js';

// d_snap — сводка из приложения «Директ» (для баннера во вкладке «Реклама»)
const store = createStore({ colls: [...COLLECTIONS, 'd_snap', 'sales_history', 'w_links', 'w_books', 'w_promolinks'] }); // w_books — для дат запуска рекламы книг, w_promolinks — ссылки Литнета кампаний
initAccent(store);
keepNavDown(); // iPhone: нижнее меню не «повисает» посреди экрана
const ui = { route: '/', range: 90, table: 'weeks', day: null, month: null };
keepPlace(ui, ['range', 'table', 'day', 'month', 'monthAt', 'adMonth', 'booksMonth', 'moneyTab']);
let theme = 'auto';
try { theme = localStorage.getItem('theme') || 'auto'; } catch { /* нет доступа к памяти браузера */ }

const app = {
  store, ui,
  get theme() { return theme; },
  setTheme(t) {
    theme = t;
    try { localStorage.setItem('theme', t); } catch { /* ок */ }
    applyTheme(); render();
  },
  rerender: () => render(),
  go(path) { setRoute(path); render(); window.scrollTo(0, 0); },
  ctx: () => getCtx(),
  fin: (m) => { const c = getCtx(); return monthFinance(m, { sales: c.sales, legacyDays: c.legacyDays, spend: c.spend, discounts: c.discounts, months: c.monthsMap, settings: c.settings, litnet: c.litnetMoney }); },
};
window.__app = app;

function applyTheme() {
  const r = document.documentElement;
  if (theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', theme);
}

// ---------- общий контекст расчётов (пересчитывается при изменении данных) ----------
let cache = null, cacheKey = '';
function getCtx() {
  const raw = store.data;
  const d = { ...raw, campaigns: classifyIncomeCampaigns(raw.campaigns,raw.settings,raw.reports) };
  const ledger = financialLedger(d.sales);
  const financialSales = ledger.sales;
  const today = todayISO();
  const key = [d.sales.length, d.books.length, d.days.length, d.campaigns.length, d.reports.length, d.months.length, JSON.stringify(d.settings), today, store.version || 0].join('|');
  if (cache && key === cacheKey) return cache;
  const legacyDays = d.days.filter((x) => x.income != null);
  const first = firstKnownDate(financialSales, legacyDays);
  // «данные по» — по продажам Литнета (ручные продажи других площадок не сдвигают дату)
  const litnetSales = financialSales.filter((s) => !s.platform || s.platform.toLowerCase() === 'литнет');
  const lastS = lastSaleDate(litnetSales.length ? litnetSales : financialSales);
  const dataEnd = lastS && lastS < today ? lastS : today;
  const hasData = !!first;
  const series = hasData ? incomeSeries(financialSales, legacyDays, first, dataEnd) : [];
  const monthsMap = Object.fromEntries(d.months.map((m) => [m.id, m]));
  const spend = spendByMonthChannel(d.campaigns, d.reports, monthsMap, today);
  const forecast = monthSpendForecast(d.campaigns, d.reports, today);
  // «Литнет платит» по оферте: порог и скидка — от использованного бюджета месяца (текущий — прогноз на весь месяц);
  // скидка не больше комиссии Литнета за месяц минус 1 ₽ (проверяем по закрытым месяцам). Оплаты — для справки.
  const litnetPayments = litnetPaymentsByMonth(d.campaigns);
  const confirmed = Object.fromEntries(d.months.filter((m) => m.litnetDiscountConfirmed).map((m) => [m.id, { amount: m.litnetDiscountAmount }]));
  const litnetMoney = litnetMoneyByMonth(litnetSales);
  const caps = Object.fromEntries(Object.entries(litnetMoney).filter(([k]) => k < monthKey(today)).map(([k, v]) => [k, v.fee]));
  const discounts = litnetDiscounts(litnetDiscountBase(spend, forecast, today), { threshold: Number(d.settings.litnetThreshold), pct: Number(d.settings.litnetPct) / 100, forecastMonth: monthKey(today), payments: litnetPayments, caps, toDate: { used: spend[monthKey(today)]?.litnet || 0, fee: litnetMoney[monthKey(today)]?.fee ?? 0 } }, confirmed);
  const booksById = Object.fromEntries(d.books.map((b) => [b.id, b]));
  cache = {
    data: d, settings: d.settings, today, sales: financialSales, ledgerWarnings: ledger.warnings,
    salesReconciliation: hasData ? financialReconcile(financialSales, first, dataEnd) : null,
    legacyDays, books: d.books, booksById, campaigns: d.campaigns,
    // для выбора в формах — без снятых с продажи; сначала книги в процессе
    activeBooks: d.books.filter((b) => b.status !== 'removed').sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.title.localeCompare(b.title)),
    firstDate: first, dataEnd, hasData, series, ma: movingAverage(series.map((x) => x.royalty), 7),
    monthsMap, spend, discounts, forecast, litnetPayments, litnetMoney,
    outages: outageSet(d.days),
    titleOf: (id, fallback) => booksById[id]?.title || fallback,
  };
  cacheKey = key;
  return cache;
}

// ---------- маршруты ----------
// «День» из меню убран (12.11.2026, её «да»): открывается нажатием на плитку дня на Главной и из боковой колонки
const TABS = [['#/', 'home', 'Главная'], ['#/books', 'books', 'Книги'], ['#/ads', 'ads', 'Реклама'], ['#/money', 'money', 'Финансы'], ['#/data', 'data', 'Данные']];
function route() {
  const h = '#' + (ui.route || '/');
  const [, a, b] = h.split('/');
  if (b && a === 'book') return { tab: '#/books', view: (x) => bookPage(x, decodeURIComponent(b)) };
  if (b && a === 'ad') return { tab: '#/ads', view: (x) => adPage(x, decodeURIComponent(b)) };
  const map = { '': home, day, books, ads, money, data };
  const v = map[a ?? ''] || home;
  return { tab: '#/' + (a || ''), view: v };
}

function authScreen() {
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Учёт доходов автора</h1><p class="muted">Войдите по почте, чтобы видеть данные на телефоне и компьютере.</p>
  <form data-form="auth"><label>Электронная почта</label><input name="email" type="email" autocomplete="email" required>
  <label>Пароль (не короче 6 символов)</label><input name="pw" type="password" autocomplete="current-password" required minlength="6">
  <p id="authErr" class="down small" role="alert"></p>
  <div class="row"><button class="primary" type="submit" name="mode" value="in">Войти</button><button type="submit" name="mode" value="up" formnovalidate>Создать аккаунт</button></div>
  <p><button type="button" class="link" data-act="auth.reset">Забыли пароль?</button></p></form></div>`;
}
forms.auth = async (fd, f, e) => {
  const mode = e.submitter?.value || 'in', email = fd.get('email').trim(), pw = fd.get('pw');
  const err = document.getElementById('authErr');
  err.textContent = '';
  try { await (mode === 'up' ? store.signUp(email, pw) : store.signIn(email, pw)); } catch (x) { err.textContent = authErrorText(x); }
};
acts['auth.reset'] = async () => {
  const email = (document.querySelector('form[data-form=auth] [name=email]').value || '').trim();
  if (!email) { toast('Впишите адрес почты и нажмите ещё раз'); return; }
  try { await store.reset(email); toast('Письмо для смены пароля отправлено'); } catch (x) { toast(authErrorText(x)); }
};

let afterFn = null;
function render() {
  if (!store.user) { authScreen(); return; }
  const { tab, view } = route();
  const c = getCtx();
  const r = view(app) || { html: '' };
  const syncText = store.mode === 'local' ? '' : store.sync === 'error' ? 'ошибка синхронизации' : store.sync === 'pending' ? 'сохраняется…' : !navigator.onLine ? 'нет сети — локальные данные' : store.loaded?.sales ? 'синхронизировано' : '';
  document.getElementById('app').innerHTML = `${store.mode === 'local' ? '<div class="demo">Пробный режим: данные только в этом браузере. Синхронизация появится после настройки Firebase.</div>' : ''}
  <div class="top"><div><h1>Доходы</h1><small>${esc(c.settings.pseudonym)} · ${c.hasData ? 'данные по ' + fmtDate(c.dataEnd) : 'данных пока нет'}${syncText ? ' · ' + syncText : ''}</small></div>
  <div class="row">${ecoSwitch('income')}<button data-act="theme.toggle" aria-label="Тема" title="Тема">${ic(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'auto')}</button></div></div>
  <main>${c.ledgerWarnings?.length || (c.salesReconciliation && !c.salesReconciliation.ok) ?
    `<div class="alert bad"><b>Нужна проверка финансовых данных</b><p class="small">Найдены несверенные ручные записи или некорректные данные (${c.ledgerWarnings?.length || 0}). Проверь раздел «Данные» и исходный CSV. До сверки суммы могут быть предварительными.</p></div>` : ''}
  ${tidyNums(r.html)}</main>
  ${wide() ? `<aside class="side">${(() => { try { return tidyNums(sideIncome(c, { home: tab === '#/' })); } catch (e) { console.error(e); return ''; } })()}</aside><button class="side-grip" aria-label="Скрыть или показать панель «Сегодня»" title="Потяните вправо, чтобы скрыть"><span></span></button>` : ''}
  <nav class="tabs">${TABS.map(([h, i, t]) => `<a href="#" data-act="go" data-to="${h.slice(1)}" class="${tab === h ? 'on' : ''}" title="${t}"><b>${ic(i)}</b><span class="nl">${t}</span></a>`).join('')}<button class="nav-toggle" data-act="nav.mini" aria-label="Свернуть или развернуть меню" title="Свернуть меню">${ic('chevron')}</button></nav>`;
  afterFn = r.after || null;
  afterFn?.();
}
acts['theme.toggle'] = () => app.setTheme({ auto: 'light', light: 'dark', dark: 'auto' }[theme]);

// Не перерисовываем, пока человек что-то печатает в форме
let pending = false;
function safeRender() {
  const ae = document.activeElement;
  if (ae && ae.closest?.('main') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { pending = true; return; }
  render();
}
document.addEventListener('focusout', () => { if (pending) setTimeout(() => { if (!document.activeElement?.closest?.('main') || !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { pending = false; render(); } }, 150); });
// «примерка» базы сбрасывается при уходе; месяц на «Рекламе» — когда уходим с рекламы (открывается текущий)
function setRoute(path) {
  ui.route = path; ui.baseTry = null;
  if (path !== '/ads' && !path.startsWith('/ad/')) ui.adMonth = null;
  if (path !== '/books' && !path.startsWith('/book/')) ui.booksMonth = null;
}
acts.go = (d) => { if (d.mtab) ui.moneyTab = d.mtab; if (d.day) ui.day = d.day; setRoute(d.to); window.scrollTo(0, 0); }; // data-mtab — сразу нужная вкладка «Финансов»
// широкий экран: меню слева, колонка «Сегодня» справа
const wide = () => window.matchMedia('(min-width: 1180px)').matches;
let rt, wasWide = wide();
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (wide() !== wasWide) { wasWide = wide(); render(); } else afterFn?.(); }, 150); });
window.addEventListener('online', render); window.addEventListener('offline', render);

installHandlers(() => render());
// выгрузку Литнета можно просто перетащить в окно «Доходов» — загрузится так же, как кнопкой «Загрузить выгрузку»
if (typeof document !== 'undefined') {
  const isFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragover', (e) => { if (isFile(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!isFile(e)) return;
    e.preventDefault();
    const f = [...e.dataTransfer.files].find((x) => /\.(csv|txt)$/i.test(x.name));
    if (!f) { toast('Перетащите выгрузку Литнета — файл .csv'); return; }
    changes['imp.any']?.('', { files: [f], value: '' });
  });
}
watchForUpdates();
try { sessionStorage.removeItem('staleReload'); } catch { /* нет доступа к памяти браузера */ }
applyTheme();
// правая колонка «Сегодня»: шторка — потянуть вправо (или нажать), чтобы скрыть; потянуть обратно — показать
try { document.documentElement.classList.toggle('side-off', localStorage.getItem('sideOff') === '1'); } catch { /* ок */ }
const setSide = (off) => { document.documentElement.classList.toggle('side-off', off); try { localStorage.setItem('sideOff', off ? '1' : '0'); } catch { /* ок */ } setTimeout(() => window.dispatchEvent(new Event('resize')), 320); };
document.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.side-grip');
  if (!grip) return;
  e.preventDefault();
  const aside = document.querySelector('aside.side'), x0 = e.clientX, off0 = document.documentElement.classList.contains('side-off');
  let dx = 0;
  document.documentElement.classList.add('side-drag');
  const move = (ev) => {
    dx = ev.clientX - x0;
    const w = aside?.offsetWidth || 356, shift = Math.max(0, Math.min(w, (off0 ? w : 0) + dx));
    if (aside) aside.style.transform = `translateX(${shift}px)`;
    grip.style.transform = `translateX(${shift - (off0 ? w : 0)}px)`;
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
    document.documentElement.classList.remove('side-drag');
    if (aside) aside.style.transform = ''; grip.style.transform = '';
    // короткое нажатие — переключить; протянули — по направлению
    if (Math.abs(dx) < 6) setSide(!off0); else setSide(off0 ? dx > -60 : dx > 60);
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// меню слева на компьютере: свёрнутое (только иконки) или полное — запоминаем
try { document.documentElement.classList.toggle('nav-mini', localStorage.getItem('navMini') === '1'); } catch { /* ок */ }
acts['nav.mini'] = () => { const on = document.documentElement.classList.toggle('nav-mini'); try { localStorage.setItem('navMini', on ? '1' : '0'); } catch { /* ок */ } setTimeout(() => window.dispatchEvent(new Event('resize')), 300); };
// изменения базы — одной перерисовкой за кадр: при импорте продажи пишутся кусками, и раньше экран пересчитывался после каждого
let renderQueued = false;
store.subscribe(() => { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; safeRender(); }); });
startAiAutoSync(store, ['income', 'direct']);
store.init().then(() => {
  render();
  // Разовое исправление: раньше по умолчанию стояло 6 %, для самозанятой при агентском договоре с Литнетом — 4 % с полной цены
  let fixed = false;
  const fixTax = () => {
    if (fixed || !store.user || !store.settingsLoaded) return; // ждём настоящие настройки из базы, чтобы ничего не затереть
    const s = store.data.settings;
    if (s.taxVersion === 2) { fixed = true; return; }
    fixed = true;
    store.saveSettings({ taxRate: 4, taxBase: 'gross', taxVersion: 2 }).then(() => toast('Ставка налога исправлена на 4 % (самозанятая, доход от физлиц)')).catch(() => { fixed = false; });
  };
  setTimeout(() => { store.subscribe(fixTax); fixTax(); }, 1500);
  // Разовое исправление дат и базы двух кампаний (по просьбе: «тестовый» и «Таргет Альпийский»)
  let campFixed = false;
  const fixCampaigns = async () => {
    if (campFixed || !store.user || !store.settingsLoaded || !store.loaded?.campaigns) return;
    if (store.data.settings.campFix202610) { campFixed = true; return; }
    campFixed = true;
    const base = { baseMode: 'range', baseFrom: '2026-09-01', baseTo: '2026-09-13' };
    const plan = { 'тестовый': { start: '2026-09-14', end: '2026-10-04', ...base }, 'таргет альпийский': { start: '2026-10-05', end: '2026-11-07', ...base } };
    try {
      for (const k of store.data.campaigns) {
        const p = plan[(k.name || '').trim().toLowerCase()];
        if (p) await store.put('campaigns', { ...k, ...p });
      }
      await store.saveSettings({ campFix202610: true });
    } catch { campFixed = false; }
  };
  // База теперь всегда автоматическая: убираем сохранённые вручную базы (разово)
  let baseFixed = false;
  const fixBase = async () => {
    if (baseFixed || !store.user || !store.settingsLoaded || !store.loaded?.campaigns || !store.data.settings.campFix202610) return;
    if (store.data.settings.baseAuto202610) { baseFixed = true; return; }
    baseFixed = true;
    try {
      for (const k of store.data.campaigns) if (k.baseMode && k.baseMode !== 'auto') await store.put('campaigns', { ...k, baseMode: 'auto', baseFrom: '', baseTo: '', baseValue: null });
      await store.saveSettings({ baseAuto202610: true });
    } catch { baseFixed = false; }
  };
  // Отчёт таргетологов по кампании «тестовый» (фактический расход по неделям) — вносим разово, если его ещё нет
  let repFixed = false;
  const fixReports = async () => {
    if (repFixed || !store.user || !store.settingsLoaded || !store.loaded?.campaigns || !store.loaded?.reports) return;
    if (store.data.settings.rep202610) { repFixed = true; return; }
    repFixed = true;
    try {
      const k = store.data.campaigns.find((x) => (x.name || '').trim().toLowerCase() === 'тестовый');
      if (k && !store.data.reports.some((r) => r.campaignId === k.id)) {
        const weeks = [['2026-09-14', '2026-09-20', 2718.72, 16815, 327], ['2026-09-21', '2026-09-27', 2983.02, 25792, 372], ['2026-09-28', '2026-10-04', 1835.25, 19269, 221]];
        for (const [start, end, spend, impressions, clicks] of weeks) await store.put('reports', { id: `r_${k.id}_${start}`, campaignId: k.id, start, end, spend, impressions, clicks });
      }
      await store.saveSettings({ rep202610: true });
    } catch { repFixed = false; }
  };
  setTimeout(() => { store.subscribe(fixReports); fixReports(); }, 3000);
  setTimeout(() => { store.subscribe(fixBase); fixBase(); }, 2500);
  setTimeout(() => { store.subscribe(fixCampaigns); fixCampaigns(); }, 1500);
}).catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="auth"><h1>Не удалось запустить</h1><p>${esc(e.message || e)}</p><p class="muted">Проверьте интернет и настройки Firebase.</p></div>`;
});
