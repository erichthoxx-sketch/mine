// Первый самостоятельный рекламный тест: план и расчёты. Никаких действий в Директе.
import { goalTotals } from './dcalc.js';

export const FIRST_LAUNCH = {
  book: 'Развод для черной вдовы',
  prepDate: '2026-11-01',
  publicationDate: '2026-11-09',
  subscriptionDate: '',
  subscriptionOpen: false,
  bookUrl: '',
  budget: 10000,
  royalty: '',
  hypothesis: '',
  creativeReady: false,
  goalVerified: false,
  limitVerified: false,
  campaignId: '',
  actualStart: '',
};

export const firstLaunchOf = (settings = {}) => ({ ...FIRST_LAUNCH, ...(settings.direct?.firstLaunch || {}) });
export const paidName = (name = '') =>
  /покуп|оплат|купил|purchase|payment|paid/i.test(name)
  && !/начал|начат|start|begin|корзин/i.test(name);

// Главная цель должна быть одной покупкой, а не суммой «начала покупки» + «покупки».
export function purchaseGoal(m = null) {
  const main = (m?.main || []).map(String);
  if (main.length !== 1) return null;
  const goal = (m?.goals || []).find((g) => String(g.id) === main[0]);
  return goal && paidName(goal.name) ? goal : null;
}

export function launchReadiness(cfg, { today, campaigns = [], metrika = null } = {}) {
  const goal = purchaseGoal(metrika);
  const picked = campaigns.find((x) => String(x.id) === String(cfg.campaignId));
  const checks = [
    { id: 'subscription', ok: !!cfg.subscriptionOpen && !!cfg.subscriptionDate && cfg.subscriptionDate <= today, label: 'Открыта платная подписка (4–5 глав)' },
    { id: 'goal', ok: !!goal && !!cfg.goalVerified, label: 'Подтверждена цель настоящей оплаты в Метрике' },
    { id: 'creative', ok: !!String(cfg.hypothesis || '').trim() && !!cfg.creativeReady, label: 'Составлена гипотеза и подготовлено объявление' },
    { id: 'limit', ok: !!cfg.limitVerified && Number(cfg.budget) > 0, label: 'Проверен лимит расходов в кабинете Директа' },
    { id: 'campaign', ok: !!picked && picked.state === 'ON', label: 'Выбрана действующая собственная кампания' },
  ];
  return { ready: checks.every((x) => x.ok), checks, goal, picked };
}

// Статистика теста строго по выбранной кампании с фактической даты ее старта.
// Не использует старые кампании, всю Метрику сайта или продажи от сторонних таргетологов.
export function launchMetrics(cfg, { daily = [], conv = [], today, goalId = null } = {}) {
  const budget = Number(cfg.budget) > 0 ? Number(cfg.budget) : 10000;
  const start = cfg.actualStart;
  if (!start || !cfg.campaignId || !today || today < start) {
    return { budget, spent: 0, balance: budget, clicks: 0, conversions: null, cpa: null, estimate: null, estimatedProfit: null, dataReady: false };
  }
  const from = start;
  const cid = Number(cfg.campaignId);
  const totals = goalTotals(daily, goalId ? conv : [], from, today, { cid, goals: goalId ? [goalId] : [] });
  const royalty = Number(cfg.royalty);
  const estimate = goalId && royalty > 0 ? totals.conv * royalty : null;
  return {
    budget, spent: totals.cost, balance: Math.max(0, budget - totals.cost),
    clicks: totals.clicks, conversions: goalId ? totals.conv : null, cpa: goalId ? totals.cpa : null,
    estimate, estimatedProfit: estimate == null ? null : Math.round((estimate - totals.cost) * 100) / 100,
    dataReady: true,
  };
}

// ---------- план запуска по фазам: подготовка → бесплатные главы → подписка ----------
// Даты берутся сами: публикация — из Мастерской (w_books.publishStart), старт подписки и ссылка на Литнет — с сайта
// (книга в админке: «Дата старта подписки», поле «Литнет»); то, что владелица вписала в плане, — главнее.
const libName = (name = '') => /библиотек/i.test(name);
export const libraryGoal = (m = null) => (m?.goals || []).find((g) => libName(g.name)) || null;
export const buyGoal = (m = null) => (m?.goals || []).find((g) => paidName(g.name)) || null;
const norm = (t) => String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, '');
const sameBook = (a, b) => !!norm(a) && norm(a) === norm(b);
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const addD = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Ценность библиотеки — только по зрелой когорте «добавила → позже купила».
// Общие количества двух разных целей Метрики НЕ являются конверсией одних и тех же людей.
export function libraryValue({ royalty = 0, cohortRate = null, cohortEligible = 0 } = {}) {
  if (!(royalty > 0)) return null;
  if (cohortEligible < 20 || !Number.isFinite(cohortRate) || cohortRate < 0 || cohortRate > 1)
    return { share: null, value: null, measured: false };
  return { share: cohortRate, value: Math.round(royalty * cohortRate), measured: true };
}

export const PHASES = [
  { id: 'prep', name: 'Подготовка' },
  { id: 'free', name: 'Бесплатные главы' },
  { id: 'paid', name: 'Подписка' },
];

export function launchPlan(cfg, { today, wbooks = [], siteBooks = [], metrika = null, campaigns = [], royalty = null, mkTotals = null, cohorts = null } = {}) {
  const wb = wbooks.find((b) => sameBook(b.title, cfg.book)) || null;
  const sb = siteBooks.find((b) => sameBook(b.title, cfg.book)) || null;
  const pubDate = cfg.publicationDate && cfg.pubManual ? cfg.publicationDate : wb?.publishStart || cfg.publicationDate || '';
  const subDate = cfg.subscriptionDate || sb?.startDate || wb?.subStart || '';
  // ссылка на книгу: вписанная в плане → с сайта → из Мастерской (Маркетинг → книга → «Для таргетолога»)
  const wbLink = /litnet\.com\//.test(wb?.direct?.link || '') ? wb.direct.link : '';
  const bookUrl = cfg.bookUrl || sb?.litnet || wbLink || '';
  const src = { pub: cfg.pubManual ? 'plan' : wb?.publishStart ? 'workshop' : 'plan', sub: cfg.subscriptionDate ? 'plan' : sb?.startDate ? 'site' : wb?.subStart ? 'workshop' : '', url: cfg.bookUrl ? 'plan' : sb?.litnet ? 'site' : wbLink ? 'workshop' : '' };
  const phase = !pubDate || today < pubDate ? 'prep' : subDate && today >= subDate ? 'paid' : 'free';
  const lib = libraryGoal(metrika), buy = buyGoal(metrika);
  const roy = Number(cfg.royalty) > 0 ? Number(cfg.royalty) : royalty > 0 ? royalty : null;
  const picked = campaigns.find((x) => String(x.id) === String(cfg.campaignId)) || null;
  const mature = picked && cohorts?.camps?.[String(picked.id)]?.libToBuy?.[30];
  const lv = libraryValue({ royalty: roy, cohortRate: mature?.rate ?? null, cohortEligible: mature?.eligible || 0 });
  // деньги: на бесплатные главы — треть бюджета (не больше), остальное — на подписку (примерно 3 недели)
  const freeDays = pubDate && subDate ? Math.max(1, dayDiff(pubDate, subDate)) : 14;
  const bs = budgetFrom(picked, cfg, freeDays + 21), budget = bs.total;
  const freeBudget = Math.round(budget * 0.33 / 100) * 100, paidBudget = budget - freeBudget;
  const purchaseOnly = !!picked?.goal && !!buy?.id && String(picked.goal) === String(buy.id);
  const money = { budget, src: bs.src, srcText: bs.text, freeDays, freeBudget, paidBudget, freeWeek: Math.round(freeBudget / freeDays * 7 / 10) * 10, paidWeek: Math.round(paidBudget / 3 / 10) * 10 };
  if (purchaseOnly) {
    // An independent purchase campaign has no free-chapter allocation.
    // Preserve the actual budget type; do not extrapolate a weekly cap into a total.
    const week = bs.week > 0 ? bs.week : bs.day > 0 ? bs.day * 7 : null;
    const limit = bs.week || bs.day || (bs.src === 'direct' ? bs.total : null);
    Object.assign(money, { purchaseOnly: true, budget: limit, freeBudget: 0, freeWeek: 0,
      paidBudget: limit, paidWeek: week, limitKind: bs.week ? 'week' : bs.day ? 'day' : bs.src === 'direct' ? 'period' : null });
  }
  const step = (id, ok, text, how = '') => ({ id, ok: !!ok, text, how });
  const steps = {
    prep: [
      step('goals', lib && buy, 'Цели в Метрике: «Добавление в библиотеку» и «Покупка»', lib && buy ? '' : 'Отметьте обе цели в ⚙ Настройках → «Яндекс Метрика».'),
      step('url', /litnet\.com\//.test(bookUrl), 'Ссылка на книгу на Литнете', 'Появится после создания книги на Литнете: впишите её на сайте (админка → книга → «Литнет») или в Мастерской (Маркетинг → книга → «Для таргетолога») — приложение возьмёт сама.'),
      step('campaign', picked, 'Кампания-черновик в Директе', 'Ниже — конструктор: кампания, группа, объявление и фразы без запуска.'),
      step('creative', cfg.creativeReady, 'Объявления: 2–3 варианта заголовка и обложка для сетей'),
      step('limit', cfg.limitVerified, `Недельный бюджет в Директе ≈ ${money.freeWeek} ₽ на время бесплатных глав`),
    ],
    free: [
      step('start', cfg.actualStart, 'Кампания включена в день первой главы', 'Включите кампанию в кабинете и отметьте дату ниже.'),
      step('goal', cfg.goalVerified, `Цель кампании — «${lib?.name || 'Добавление в библиотеку'}»${buy ? `, вторая — «${buy.name}»` : ''}`, 'В кабинете: кампания → стратегия → целевые действия.'),
      step('limit', cfg.limitVerified, `Недельный бюджет ≈ ${money.freeWeek} ₽`),
    ],
    paid: [
      step('switch', cfg.buySwitched || (picked?.goal && buy && Number(picked.goal) === Number(buy.id)), `Цель «${buy?.name || 'Покупка книги'}» — проверить после открытия подписки`, 'Покупки можно тестировать после открытия платного доступа; без накопленных рекламных покупок алгоритм может сократить показы. Ориентир 10 покупок в неделю, но это не запрет на тест. Изменение цели — только вручную.'),
      step('limit2', cfg.limit2Verified, purchaseOnly ? (money.paidWeek != null ? `Лимит на покупки: ${money.paidWeek} ₽ в неделю${money.limitKind === 'day' ? ' (из дневного лимита)' : ''}` : 'Проверить фактический лимит кампании на покупки в Директе') : `Недельный бюджет ≈ ${money.paidWeek} ₽ на подписку`),
    ],
  };
  const next = phase === 'prep' ? { date: pubDate, text: 'первая глава — включаем рекламу' } : phase === 'free' ? { date: subDate, text: subDate ? 'старт подписки — проверяем первые покупки, цель пока не меняем' : 'дата старта подписки ещё не известна' } : { date: subDate ? addD(subDate, 14) : '', text: 'две недели подписки — подводим итоги' };
  return { book: cfg.book, wb, sb, pubDate, subDate, bookUrl, src, phase, lib, buy, royalty: roy, libValue: lv, money, picked, steps, next, mk: mkTotals, daysToNext: next.date ? dayDiff(today, next.date) : null };
}

// Даты для Планера Мастерской (и оттуда — в Todoist)
export function launchMilestones(p) {
  const out = [], add = (date, title, sub) => { if (date) out.push({ date, title, sub }); };
  const b = `«${p.book}»`;
  if (p.pubDate) { add(addD(p.pubDate, -3), `Реклама ${b}: проверить черновик кампании`, 'Директ → Реклама → план запуска'); add(p.pubDate, `Включить рекламу ${b}`, 'цель — добавление в библиотеку'); }
  if (p.subDate) { add(p.subDate, `Реклама ${b}: проверить покупки, не менять цель автоматически`, 'старт подписки: сохранить библиотеку до 10 рекламных покупок за неделю'); add(addD(p.subDate, 14), `Итоги рекламы ${b}`, 'Директ → Реклама: окупаемость и что дальше'); }
  return out;
}

// Запуски — по каждой книге «в процессе» (Мастерская): свой план в direct.launches[id книги].
// Старый единственный план (direct.firstLaunch) подхватывается для своей книги, пока не сохранён новый.
export function launchesOf(settings = {}, wbooks = []) {
  const d = settings.direct || {}, saved = d.launches || {}, legacy = d.firstLaunch || null;
  return wbooks.filter((b) => b?.title && (b.status || 'progress') === 'progress').map((b) => ({ id: String(b.id),
    cfg: { ...FIRST_LAUNCH, prepDate: '', publicationDate: '', ...(saved[b.id] || (legacy && sameBook(legacy.book, b.title) ? legacy : {})), book: b.title } }));
}
// Бюджет — из самой кампании в Директе (бюджет на период, недельный или дневной); нет кампании — план из приложения
export function budgetFrom(picked, cfg, days = 35) {
  const b = picked?.budget;
  if (b?.kind === 'period' && b.amount > 0) return { total: b.amount, src: 'direct', text: `бюджет на период ${b.amount} ₽` };
  if (b?.kind === 'week' && b.amount > 0) return { total: Math.round(b.amount * days / 7), src: 'direct', week: b.amount, text: `недельный бюджет ${b.amount} ₽` };
  if (picked?.daily > 0) return { total: Math.round(picked.daily * days), src: 'direct', day: picked.daily, text: `дневной бюджет ${picked.daily} ₽` };
  return { total: Number(cfg.budget) > 0 ? Number(cfg.budget) : 10000, src: 'plan', text: '' };
}

// ---------- проверка бюджета: хватит ли, чтобы Директ обучился, сколько стоит читатель, что с целями месяцев ----------
// cpc — цена клика (свой Директ за 30 дней → прошлая реклама в «Доходах» → осторожное предположение);
// crLib — доля визитов с добавлением в библиотеку по Метрике автора; для рекламы берём половину (приходят «холодные»).
// goals — цели «Доходов» по месяцам {месяц: роялти}. Ориентир обучения стратегии на конверсии — около 10 целей в неделю.
export const LEARN_WEEK = 10;
export function budgetCheck(p, { cpc = null, cpcSrc = '', crLib = null, goals = {} } = {}) {
  const lines = [], c = cpc > 0 ? cpc : 9, cr = crLib > 0 ? crLib * 0.5 : 0.08;
  if (p.money.purchaseOnly) {
    const limit = p.money.budget, week = p.money.paidWeek;
    const unit = { week: 'в неделю', day: 'в день', period: 'на период' }[p.money.limitKind];
    lines.push({ k: 'limit', ok: limit != null, text: limit != null
      ? `Лимит кампании на покупки: ${limit} ₽ ${unit}. Не распределяем его на бесплатные главы.`
      : 'Лимит кампании на покупки не подтверждён API. Проверьте его в кабинете Директа.' });
    if (p.royalty > 0) lines.push({ k: 'buy', ok: true, text: `Среднее роялти книги: ${p.royalty.toFixed(2)} ₽. Это условный предел CPA с НДС, только если событие означает оплаченный экземпляр этой книги.${week != null ? ' Для расчёта числа покупок используйте фактический недельный расход с НДС, а не лимит стратегии.' : ''} Фактическая окупаемость не подтверждена.` });
    else lines.push({ k: 'buy', ok: false, text: 'Нет подтвержденного роялти книги для расчета порога окупаемости.' });
    return { cpc: null, cpcSrc: '', cr: null, libCost: null, needWeek: null, ok: limit != null, lines };
  }
  const libCost = c / cr; // ожидаемая цена одного добавления в библиотеку
  const needWeek = Math.round(LEARN_WEEK * libCost / 10) * 10;
  const gotWeek = Math.round(p.money.freeWeek / libCost);
  const ok = p.money.freeWeek >= needWeek;
  lines.push({ k: 'learn', ok, text: `Чтобы Директ обучился на библиотеке, нужно около ${LEARN_WEEK} добавлений в неделю ≈ ${needWeek} ₽ в неделю. Сейчас на бесплатные главы — ${p.money.freeWeek} ₽ в неделю: это ≈ ${gotWeek} добавлений.${ok ? '' : ' Мало для обучения: либо добавьте бюджет на этот этап, либо ставьте стратегию на клики, а на конверсии переходите, когда наберутся добавления.'}` });
  if (p.libValue?.value != null) {
    const fine = libCost <= p.libValue.value;
    lines.push({ k: 'lib', ok: fine, text: `Ожидаемая цена добавления ≈ ${Math.round(libCost)} ₽, а одно добавление приносит ≈ ${p.libValue.value} ₽ будущих покупок.${fine ? ' Окупается.' : ' Пока дороже, чем приносит: этап бесплатных глав — вложение в старт подписки, его смысл — читатели в библиотеке к старту.'}` });
  }
  if (p.royalty) lines.push({ k: 'buy', ok: true, text: `Покупатель окупается, если обходится не дороже ${Math.round(p.royalty)} ₽ (доход с покупки по «Доходам»). Весь бюджет ${p.money.budget} ₽ окупится при ≈ ${Math.ceil(p.money.budget / p.royalty)} покупках из рекламы.` });
  // по месяцам: сколько рекламы этого запуска придётся на месяц и сколько покупок нужно, чтобы цель месяца не пострадала
  if (p.pubDate) {
    const byMonth = {}, put = (from, days, perDay) => { for (let i = 0; i < days; i++) { const m = addD(from, i).slice(0, 7); byMonth[m] = (byMonth[m] || 0) + perDay; } };
    put(p.pubDate, p.money.freeDays, p.money.freeBudget / p.money.freeDays);
    put(p.subDate || addD(p.pubDate, p.money.freeDays), 21, p.money.paidBudget / 21);
    for (const [m, spend] of Object.entries(byMonth).sort()) {
      const g = goals[m], need = p.royalty ? Math.ceil(spend / p.royalty) : null;
      lines.push({ k: 'month', month: m, ok: true, spend: Math.round(spend), goal: g || null, text: `реклама запуска ≈ ${Math.round(spend)} ₽${g ? ` при цели месяца ${g} ₽` : ''}${need ? ` — чтобы реклама не съела цель, ей нужно вернуть ≈ ${need} покупок` : ''}.` });
    }
  }
  return { cpc: c, cpcSrc: cpc > 0 ? cpcSrc : 'предположение', cr, libCost: Math.round(libCost), needWeek, ok, lines };
}
// A confirmed purchase-only strategy must not be downgraded by the generic launch heuristic.
export function recommendedLaunchGoal(plan) {
  if (plan.money?.purchaseOnly) return plan.buy || null;
  return (plan.phase === 'paid' && plan.purchaseDataReady && plan.buy7 >= 10 ? plan.buy : plan.lib || plan.buy) || null;
}
export { sameBook };
