// «Пульт» — главная «Директа»: что требует внимания и одна карточка на кампанию (состояние, деньги, цена цели, окупаемость, вывод).
// Расчёты — direct/js/pult.js. Бюджеты приложение не меняет: только подсказывает и даёт кнопки минус-фраз, паузы, привязки счётчика.
import { esc, more, openSheet, ask } from '../../../js/ui.js';
import { rub, num } from '../../../js/format.js';
import { addDays, outageSet } from '../../../js/calc.js';
import { goalsOf, campaignBookLinks, bookOfCampaign, campaignState, campaignEcon, campaignAlerts, weekBudget, campaignLevers, campaignPayback, campaignStage, NEED_BUYS } from '../pult.js';
import { royaltyPerSale, litnetPage } from '../mcalc.js';
import { matchingSaleName } from '../bookeconomics.js';
import { libraryValue } from '../launchcalc.js';
import { placementRows, qualityAlerts } from '../qualitycalc.js';
import { metrikaOf } from './metrika.js';
import { todo } from './home.js';
import { homeView } from './home.js';
import { demo } from '../demo.js';
import { diagStrip } from './diagnose.js';
import { actBtn, q } from './common.js';
import { ic } from '../../../js/icons.js';
import { litTagInfo } from '../../../js/littag.js';
import { weekKeyOf } from '../weekreview.js';
import { approvalQueue, retargetItems, newAdItems, winnerQueryItems, litTagItems } from '../autorules.js';
import { spoilerHits, spoilerList } from '../../../js/spoilers.js';
import { execPlan, lastPlanErrors } from '../sync.js';
import { resolvedLaunches, goalSwitch, siteBooks } from './launchctx.js';
import { acts, toast } from '../../../js/ui.js';
import { syncWatch } from '../watch.js';
import { changes } from '../../../js/ui.js';
import { conversionEvidence } from '../evidence.js';
import { spendEvidence, campaignGoalEvidence } from '../portfolio.js';
import { portfolioCard } from './portfolio.js';
import { decisionCard, decisionsOf } from './decisions.js';
import { decisionAllowsReview, goalKind } from '../decisions.js';
import { convTotal } from '../dcalc.js';
import {visibleMetrics} from '../visible-metrics.js';
import { logOf } from '../demo.js';
import { campaignBudgetText } from '../campaign-budget.js';

const TONE = { good: 'up', bad: 'down', warn: 'warnc', even: '', wait: 'muted', muted: 'muted' };
const ORDER = { idle: 0, rejected: 0, capped: 1, on: 2, soon: 3, moderation: 4, stopped: 5, draft: 6, ended: 7, archived: 8 };

// Всё, что нужно для расчёта по кампаниям — один раз на экран
export function pultModel(a) {
  const c = a.ctx(), main = a.snap('main') || {}, stats = a.snap('stats') || {}, cohorts = a.snap('cohorts');
  const t = c.today, m = metrikaOf(c) || {}, skip = outageSet(c.data.days || []);
  const daily = stats.daily || [], conv = stats.conv || [], ads = main.ads || [];
  const ev = conversionEvidence(stats, t);
  const links = campaignBookLinks(c);
  const cohortsReady = !demo.on && !c.settings.direct?.sandbox && !c.settings.direct?.cohortsErr && cohorts?.to >= addDays(t, -3) && cohorts.to < t;
  const rows = (main.campaigns || []).filter((x) => x.state !== 'ARCHIVED').map((camp) => {
    const goals = goalsOf(m, camp), book = bookOfCampaign(camp, ads, c.data.w_books || [], links);
    const saleName = matchingSaleName(book?.title, c.data.sales);
    const sold = saleName ? royaltyPerSale(c.data.sales || [], t, { book: saleName }) : null;
    const landingId = litnetPage(book?.href).bookId;
    const mature = cohortsReady && landingId ? cohorts.campBooks?.[camp.id]?.[landingId]?.libToBuy?.[30] : null;
    const lv = libraryValue({ royalty: sold?.perSale, cohortRate: mature?.rate, cohortEligible: mature?.eligible });
    const goalIds = [goals.lib, ...goals.buy].filter(Boolean);
    const covered = (from) => goalIds.length > 0 && spendEvidence(stats, from, t, { today: t }).ready &&
      goalIds.every((id) => campaignGoalEvidence(stats, camp, m, id, from, t, t, { skip }));
    const from30 = addDays(t, -29), from=camp.start&&camp.start>from30&&camp.start<=t?camp.start:from30;
    const verified = demo.on ? ev.ready : covered(from);
    const verifiedGoal=id=>demo.on?ev.ready:!!id&&spendEvidence(stats,from,t,{today:t}).ready&&campaignGoalEvidence(stats,camp,m,id,from,t,t,{skip});
    const libVerified=verifiedGoal(goals.lib),buyVerified=verifiedGoal(goals.buy[0]);
    const ownVerified=String(camp.goal||'')===String(goals.buy[0]||'missing')?buyVerified:String(camp.goal||'')===String(goals.lib||'missing')?libVerified:false;
    const lifetimeVerified = demo.on ? verified : !!camp.start && camp.start <= t && covered(camp.start);
    const perSale = sold?.qty >= 5 ? sold.perSale : null;
    const st = campaignState(camp, { daily, ads, today: t });
    const econ = campaignEcon(camp, { daily, conv, today: t, goals, perSale, libShare: lv?.share ?? null, skip, convVerified: verified,libVerified,buyVerified });
    const wk0 = weekBudget(camp, daily, t);
    // старт подписки книги: Мастерская («О книге») или сайт
    const wb = book ? (c.data.w_books || []).find((x) => x.id === book.id) : null, sbk = book && !demo.on ? siteBooks(a).find((x) => String(x.title || '').toLowerCase() === String(book.title || '').toLowerCase()) : null;
    const subStart = wb?.subStart || sbk?.startDate || '';
    const stage = campaignStage(camp, { econ, st, goals, conv, today: t, subStart, perSale, skip, convVerified: ownVerified && (String(camp.goal)===String(goals.buy[0])||verified), wk: wk0 });
    return { camp, goals, book, st, econ, perSale, stage, subStart, visible: demo.on ? null : visibleMetrics({stats,camp,metrika:m,goals,today:t,skip}), convReady: verified && econ.usable, pay: campaignPayback(camp, { daily, conv, today: t, goals, perSale, libValue: econ.libValue, skip, convVerified: lifetimeVerified }), wk: wk0, lev: campaignLevers(camp, st, { ...econ, libValue: null }, wk0, { ads, daily, today: t,goals }), alerts: campaignAlerts(camp, st, econ, { daily, conv, today: t, goals }) };
  }).sort((x, y) => (ORDER[x.st.key] ?? 9) - (ORDER[y.st.key] ?? 9));
  return { c, main, stats, m, rows, conversionEvidence: ev };
}

const money = (v) => (v == null ? '—' : rub(v, 0));
// «Этап и следующий шаг»: одна мысль, одно действие, условия — галочками; вторая кампания — одной строкой
function stageHtml(r) {
  const g = r.stage, act = g.next?.act === 'goal' ? readyGoalActs(window.__app).find((x) => x.campaign === r.camp.id) : null;
  // на виду — этап, следующий шаг и шкалы; рассуждения таргетолога — по «почему так» (её просьба: «минималистично, без стены текста»)
  return `<div class="pult-stage"><div class="row between" style="gap:10px;align-items:baseline"><b>${esc(g.title)}</b><span class="small muted">этап</span></div>
    <div class="pult-next"><div style="min-width:0"><span class="small muted">Следующий шаг</span><div><b>${esc(g.next.what)}</b></div></div>${act ? actBtn(act, 'Сменить цель', 'primary') : ''}</div>
    ${priceHtml(g)}</div>`;
}
// Цена цели и «когда на покупки» — наглядно: полоска до 10 покупок в неделю и шкала цены; объяснения — по «почему» (её просьба: «минималистично, наглядно»)
export function priceHtml(g) {
  const P = g.price, E = g.eta;
  if (!P && !E) return g.text ? `<button class="link small gp-why" data-act="gp.why" data-t="${esc([g.text, g.next?.why, g.second].filter(Boolean).join('\n'))}">почему так</button>` : '';
  const why = [g.text, ...(g.checks || []).map((x) => `${x.ok ? '✓' : '○'} ${x.text}`), g.next?.why ? `Следующий шаг: ${g.next.what} — ${g.next.why}.` : '', E?.text, P?.ready ? P.text : P?.why, P?.ready ? P.why : '', P?.forBuy ? `Когда переключите на покупку — ставьте ≈ ${P.forBuy.rec} ₽ за покупку (предел ${P.forBuy.max} ₽).` : '', g.second ? `Вторая кампания. ${g.second}` : ''].filter(Boolean).join('\n');
  const bar = E && E.val != null ? (() => { const v = Math.max(0, E.val), w = Math.min(100, v / NEED_BUYS * 100);
    return `<div class="gp-l"><span>Покупок в неделю</span><b>${(Math.round(v * 10) / 10).toString().replace('.', ',')} из ${NEED_BUYS}</b></div>
      <div class="gp-bar${E.k === 'now' ? ' ok' : ''}"><i style="width:${w.toFixed(1)}%"></i></div><div class="gp-s ${E.k === 'now' ? 'up' : ''}">${E.pre ? 'ожидаю после открытия подписки · ' : ''}${esc(E.brief)}</div>`; })()
    : E ? `<div class="gp-l"><span>На покупку</span><b>${esc(E.brief)}</b></div>` : '';
  const scale = P?.ready ? (() => { const top = Math.max(P.max * 1.3, (P.now || 0) * 1.1, (P.fact || 0) * 1.1), X = (v) => Math.min(100, v / top * 100).toFixed(1);
    const mk = (v, cls, label) => (v == null ? '' : `<span class="gp-m ${cls}" style="left:${X(v)}%"><i></i><em>${label} ${v}</em></span>`);
    return `<div class="gp-l"><span>Цена цели · ${P.onBuy ? 'покупка' : 'добавление'}</span><b class="${P.k === 'down' ? 'down' : P.k === 'up' ? 'up' : ''}">${esc(P.brief)}</b></div>
      <div class="gp-sc"><div class="gp-ok" style="width:${X(P.max)}%"></div>${mk(P.rec, 'rec', 'совет')}${mk(P.now, 'now', 'сейчас')}${mk(P.max, 'max', 'предел')}</div>
      <div class="gp-s muted">${P.fact != null ? `фактически выходит ${P.fact} ₽` : ''}</div>`; })() : P ? `<div class="gp-l"><span>Цена цели</span><b class="muted">нужны данные</b></div>` : '';
  return `<div class="pult-gp">${bar}${scale}<button class="link small gp-why" data-act="gp.why" data-t="${esc(why)}">почему так</button></div>`;
}
acts['gp.why'] = (d) => { openSheet('Почему так', d.t.split('\n').map((x) => `<p style="margin:0 0 10px">${esc(x)}</p>`).join('') + '<p class="small muted">Знаки «?» в Диагнозе объясняют каждую цифру подробнее.</p>', null); return false; };
// Смену цели предлагаем, только когда покупок с рекламы хватает для обучения (этап «switch» с NEED_BUYS за 7 дней)
export function readyGoalActs(a) {
  if (demo.on || a.ctx().settings.direct?.sandbox || a.ui.busy || a.snap('stats')?.detailsPending || a.snap('stats')?.detailsError) return [];
  let acts0 = []; try { acts0 = resolvedLaunches(a).map((L) => goalSwitch(L.plan)).filter(Boolean); } catch { return []; }
  if (!acts0.length) return [];
  const M = pultModel(a), rows = M.rows, D = decisionsOf(a,M), paired = new Set(D.parallel.flatMap(g=>g.campaigns.map(x=>String(x.cid))));
  const skip=outageSet(M.c.data.days||[]), from=addDays(M.c.today,-7), to=addDays(M.c.today,-1), log=logOf(a)||[];
  return acts0.filter(x=>{const r=rows.find(y=>y.camp.id===x.campaign), goal=r?.goals.buy[0]; return r?.stage?.key==='switch' && goalKind(r)==='lib' && decisionAllowsReview(D,r,log,M.c.today) && !paired.has(String(x.campaign)) && goal && campaignGoalEvidence(M.stats,r.camp,M.m,goal,from,to,M.c.today,{skip}) && spendEvidence(M.stats,from,to,{today:M.c.today}).ready && convTotal(M.stats.conv||[],from,to,r.camp.id,[goal],skip)>=NEED_BUYS;});
}
function card(r, decision = null) {
  const { camp, book, st, econ: e, wk, lev, pay, visible:v } = r;
  const period=x=>x ? x.from.slice(8)+'.'+x.from.slice(5,7)+'–'+x.to.slice(8)+'.'+x.to.slice(5,7) : '';
  const targetSub=x=>x?.count!=null ? (x.cached?'сохранённые события · ':'')+period(x)+(x.cpa!=null?' · '+rub(x.cpa,2)+' за цель':'') : esc(x?.issue || 'нет отчёта');
  const tile = (k, v, s = '') => `<div><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  return `<div class="card pult-c"><div class="row between"><a href="#" data-act="go" data-to="/c/${camp.id}"><h2 style="margin:0">${esc(book?.title ? `«${book.title}»` : camp.name)}</h2></a><span class="small ${TONE[st.tone]}">● ${esc(st.text)}</span></div>
    ${book?.title ? `<div class="small muted">${esc(camp.name)}</div>` : ''}
    ${goalKind(r)==='buy' ? '<p class="small muted">Стратегия: покупка</p>' : goalKind(r)==='lib' ? '<p class="small muted">Стратегия: библиотека</p>' : '<p class="small muted">Цель стратегии не подтверждена</p>'}
    <p class="small muted">Бюджет из Яндекса: ${esc(campaignBudgetText(camp))}</p>
    ${!decision ? diagStrip(window.__app, r) : ''}
    <div class="tiles d-tiles">
      ${tile('Сегодня', money(v?v.today?.cost:e.today.cost), v&&!v.today?'нет свежего отчёта':`за 7 дней ${money(v?v.d7?.cost:e.d7.cost)}`)}
      ${wk ? tile('Неделя', money(v?v.week?.cost:wk.spent), `из ${money(wk.limit)}`) : tile('30 дней', money(v?v.d30?.cost:e.d30.cost), `кликов ${num(v?v.d30?.clicks:e.d30.clicks)}`)}
      ${v ? tile('В библиотеку',num(v.lib.count),targetSub(v.lib)) : tile('В библиотеку',num(e.lib30),e.cpaLib!=null?'по '+money(e.cpaLib):'за 30 дней')}
      ${v ? tile('Покупки',num(v.buy.count),targetSub(v.buy)) : tile('Покупки',num(e.buy30),e.cpaBuy!=null?'по '+money(e.cpaBuy):'за 30 дней')}
    </div>
    ${wk && (!v||v.week) ? `<div class="progress ${wk.share >= 0.9 ? 'warn' : ''}"><i style="width:${Math.min(100, wk.share * 100).toFixed(1)}%"></i></div>` : ''}
    ${v&&(v.d30||v.historical)?(()=>{const t=v.d30||v.historical;return `<p class="small muted">${t.cached?'Сохранённые строки · ':''}${period(t)} · расход ${money(t.cost)} · показов ${num(t.impr)} · кликов ${num(t.clicks)} · CTR ${t.ctr!=null?num(t.ctr*100,1)+' %':'—'} · клик ${t.cpc!=null?rub(t.cpc,2):'—'}</p>`;})():''}
    ${v?.comparison?.delta!=null?`<p class="small"><b>Цена цели: ${rub(v.comparison.before.cpa,2)} → ${rub(v.comparison.recent.cpa,2)}</b> · ${v.comparison.delta>0?'+':''}${num(v.comparison.delta*100,1)}% · ${period(v.comparison.recent)} к предыдущей неделе</p>`:''}
    <p class="small ${TONE[e.verdict.kind]}" style="margin:10px 0 0">${esc(v&&!e.usable?'Цель стратегии или её статистика не подтверждена.':e.verdict.text.charAt(0).toUpperCase() + e.verdict.text.slice(1))}${e.revenue != null && e.buy30 ? ` · расчет роялти по событиям покупки ≈ ${money(e.revenue)} (не подтвержденные продажи книги)` : ''}</p>
    ${e.libValue != null && r.perSale ? `<p class="small muted" style="margin:4px 0 0">≈ ${money(e.libValue)} за добавление — это оценка, а не деньги этой кампании: среднее роялти по книге × ${Math.round(e.libShare * 100)} % купивших в течение 30 дней после добавления. Учтены читательницы, пришедшие на эту книгу из кампании. Цель покупки может относиться и к другой книге автора.</p>` : ''}
    ${pay && pay.total != null ? `<p class="small" style="margin:6px 0 0"><b>С начала (${pay.days} дн.):</b> потрачено ${money(pay.cost)} · расчетный эквивалент роялти ${money(pay.back || 0)} → <span class="muted">события покупки любой книги: на 1 ₽ ≈ ${pay.ret.toFixed(2).replace('.', ',')} ₽ (оценка по средней цене продажи, не прибыль)</span></p>` : ''}
    ${decision ? '' : r.stage ? stageHtml(r) : ''}
    ${!decision && lev?.forecast ? `<p class="small muted" style="margin:4px 0 0">При таком темпе за неделю: ≈ ${num(Math.round(lev.forecast.lib))} добавлений за ${money(lev.forecast.cost)}${lev.forecast.royalty != null ? ` → ожидаемое роялти ≈ ${money(lev.forecast.royalty)}` : ''}</p>` : ''}
    ${!decision && lev?.levers.length ? `<div class="pult-lev"><div class="small muted" style="margin:12px 0 2px">Как заработать больше</div>${more('lev-' + camp.id, lev.levers.map((x, i) => `<div class="item"><b>${i + 1}. ${esc(x.title)}</b><div class="small muted">${esc(x.how)}</div></div>`), 2)}</div>` : ''}
    <div class="row dl-row"><button class="dl" data-act="go" data-to="/c/${camp.id}">Открыть кампанию</button>${book?.id ? `<button class="dl" data-act="go" data-to="/book/${esc(book.id)}">Книга</button>` : ''}</div></div>`;
}

function syncStatus(a, M) {
  const { c, stats } = M, d = c.settings.direct || {}, sales = c.data.sales || [];
  const mk = a.snap('mk');
  const time = (iso) => iso ? new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ожидает загрузки';
  const lastSale = sales.reduce((last, row) => row.date > last ? row.date : last, '');
  const lines = [
    ['Кампании и бюджеты', time(M.main.catalogAt || M.main.at)],
    ['Расход', (d.lastError ? d.lastError.text+' · ' : '') + time(stats.at) + (stats.spendTo?' · по '+stats.spendTo:'')],
    ['Цели рекламы', time(stats.mAt)+(stats.convTo?' · по '+stats.convTo:'')+(M.conversionEvidence.ready?'':' · '+M.conversionEvidence.reason)],
    ['Метрика автора', d.metrikaError || mk?.errors?.[0] || time(mk?.at)],
    ['Передача в «Доходы»', stats.incomeError || (d.sandbox ? 'Песочница' : time(stats.incomeAt))],
    ['Продажи из «Доходов»', lastSale ? 'последняя дата продаж ' + lastSale.split('-').reverse().join('.') : 'нет загруженных продаж'],
  ];
  return `<details class="card"${!M.conversionEvidence.ready&&!a.ui.busy?' open':''}><summary>Синхронизация данных${a.ui.busy ? ' · обновляется' : ''}</summary><div class="list">${lines.map(([name, value]) => `<div class="item"><b>${esc(name)}</b><div class="small muted">${esc(value)}</div></div>`).join('')}</div></details>`;
}

export function pultView(a) {
  const c = a.ctx(), main = a.snap('main');
  if (!main) return homeView(a); // подключение, пример, загрузка — как раньше
  const M = pultModel(a), stats = M.stats, useCenter = !demo.on && !c.settings.direct?.sandbox;
  const D = useCenter ? decisionsOf(a,M) : null;
  const byDecision = new Map((D?.items || []).filter(x=>x.cid!=null).map(x=>[String(x.cid),x]));
  // требует внимания: состояние кампаний, цена цели, площадки-сливы, потом общие подсказки (минус-слова, фразы без покупок, выгорание…)
  const alerts = M.rows.flatMap((r) => r.alerts).map((x) => `<div class="item"><b class="${TONE[x.tone]}">${esc(x.title)}</b><div class="small muted">${esc(x.how)}</div></div>`);
  const flags = qualityAlerts(placementRows(stats.placementErr || !M.conversionEvidence.ready ? [] : stats.placements || [], main.campaigns || []), { maxItems: 3 })
    .map((x) => `<div class="item"><b>Площадка ${esc(x.place)}: отказы ${Math.round(x.bounce)} %</b><div class="small muted">${num(x.clicks)} кликов, ${rub(x.cost, 0)} за 30 дней. Высокие отказы сами по себе не доказывают неэффективность. Проверьте полные цели в разделе предложений кампании.</div></div>`);
  // «Требует внимания» — только то, где нужно действие; удачные фразы — не тревога
  // метка «Мой Литнет»: за 2 дня до конца срока (меняется одной кнопкой в Мастерской → Сайт — сразу и на сайте, и в Директе)
  const lt = litTagInfo(c.settings, c.today);
  const ltTask = lt?.soon ? [`<div class="item"><b class="${lt.late ? 'down' : 'warnc'}">${lt.late ? 'Метка Литнета истекла' : `Метка Литнета действует до ${lt.until.slice(8, 10)}.${lt.until.slice(5, 7)}`}</b><div class="small muted">Создайте новую ссылку в «Мой Литнет» и вставьте её в <a href="../workshop/#/site">Мастерской → Сайт → «Новая метка»</a> — она встанет и на сайт, и в кампании.</div></div>`] : [];
  // разбор недели: с понедельника, пока не нажала «Разобрала»
  const wkOpen = (c.settings.direct?.weekDone || '') !== weekKeyOf(c.today) && M.rows.some((r) => ['on', 'capped'].includes(r.st.key) && r.econ.ran >= 2);
  const tasks = [...ltTask, ...(useCenter ? [] : alerts), ...flags, ...todo(main, stats, c, {operationalOnly:useCenter}).filter((x) => !x.includes('d-good'))];
  const live = M.rows.filter((r) => !['draft', 'ended', 'stopped'].includes(r.st.key));
  const rest = M.rows.filter((r) => !live.includes(r));
  return {
    html: `${!M.m?.counterId ? `<div class="alert">Подключите Метрику автора (⚙ Настройки) — без неё не видно добавлений в библиотеку и покупок, а значит, и окупаемости.</div>` : ''}
    ${portfolioCard(a)}
    ${!demo.on ? syncStatus(a, M) : ''}
    ${decisionCard(a, M, D)}
    ${todayCard(a, M, tasks, wkOpen)}
    ${live.map(r=>card(r,byDecision.get(String(r.camp.id)) || (useCenter ? {title:'Справочные данные',reason:'Решения для этой кампании пока не формируются.'} : null))).join('') || '<div class="card"><p class="muted">Сейчас нет идущих кампаний.</p></div>'}
    ${rest.length ? `<div class="card"><h2>Остальные кампании</h2><div class="list">${rest.map((r) => `<a class="item" href="#" data-act="go" data-to="/c/${r.camp.id}"><div class="row between"><b>${esc(r.camp.name)}</b><span class="small muted">${esc(r.st.text)}</span></div>${r.econ.d30.cost ? `<div class="small muted">за 30 дней ${money(r.econ.d30.cost)}${r.econ.lib30 ? ` · в библиотеку ${num(r.econ.lib30)}` : ''}</div>` : ''}</a>`).join('')}</div></div>` : ''}
    ${autoCard(c)}
    <div class="row dl-row"><button class="dl" data-act="go" data-to="/week">Разбор недели</button><button class="dl" data-act="go" data-to="/hooks">Крючки</button><button class="dl" data-act="go" data-to="/an">Читатели (Метрика)</button><button class="dl" data-act="go" data-to="/books">Книги</button><button class="dl" data-act="go" data-to="/quality">Качество трафика</button><button class="dl" data-act="go" data-to="/log">Что меняли</button><button class="dl" data-act="ai.dl">${ic('download')} Для нейросети</button></div>
    ${cohortLine(c.settings.direct || {})}`,
  };
}

// «Что сделать сегодня» — одним списком (13.11.2026, её «да»): разбор недели, следующий шаг каждой кампании, тревоги и предложения с галочками
function todayCard(a, M, tasks, wkOpen) {
  const q = queueOf(a), ready = readyGoalActs(a);
  // то, что есть в предложениях с галочкой, второй раз тревогой не показываем
  const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');
  const keys = q.map((x) => { const t = String(x.text || ''), i = t.indexOf(': '); return (i > 0 ? t.slice(i + 2) : t).slice(0, 40); }).filter((k) => k.length >= 12);
  const starterQ = q.some((x) => /базовые минус-слова/i.test(x.text || ''));
  tasks = tasks.filter((h) => { const t = plain(h); return !keys.some((k) => t.includes(k)) && !(starterQ && /нет стартовых минус-слов/i.test(t)); });
  const steps = M.rows.filter((r) => r.stage?.next && !['draft', 'ended', 'stopped'].includes(r.st.key) && (demo.on || M.c.settings.direct?.sandbox)).map((r) => {
    const act = r.stage.next.act === 'goal' ? ready.find((x) => x.campaign === r.camp.id) : null;
    return `<div class="item"><div class="row between" style="gap:12px;align-items:flex-start"><div style="min-width:0"><span class="small muted">${esc(r.book?.title ? `«${r.book.title}»` : r.camp.name)} · ${esc(r.stage.title.toLowerCase())}</span><div><b>${esc(r.stage.next.what)}</b></div><div class="small muted">${esc(r.stage.next.why)}</div></div>${act ? actBtn(act, 'Сменить цель', 'primary') : ''}</div></div>`;
  });
  const week = wkOpen ? [`<div class="item"><div class="row between" style="gap:12px"><div><b>Разобрать неделю</b><div class="small muted">Итог против прошлой недели, воронка, объявления, запросы, площадки — и что поменять</div></div><button class="small-btn" data-act="go" data-to="/week">Открыть</button></div></div>`] : [];
  const n = week.length + steps.length + tasks.length + q.length;
  const sec = (t) => `<div class="mk-sub">${t}</div>`;
  return `<div class="card" id="pq"><div class="row between"><h2 style="margin:0">Задачи и предложения</h2><span class="small muted">${n ? num(n) : 'всё спокойно'}</span></div>
    ${!n ? '<p class="small muted" style="margin:8px 0 0">Ничего срочного. Приложение само проверяет кампании при каждом обновлении — раз в 15 минут, пока открыто.</p>' : ''}
    ${week.length || steps.length ? sec('Шаги кампаний') + `<div class="list">${[...week, ...steps].join('')}</div>` : ''}
    ${tasks.length ? sec('Требует внимания') + `<div class="list">${more('pult-todo', tasks, 4)}</div>` : ''}
    ${q.length ? sec('Могу сделать сама — отметьте нужное') + `<div class="list">${q.map((x) => `<label class="item d-check" style="display:flex;gap:12px;align-items:flex-start;cursor:pointer"><input type="checkbox" data-pq="${esc(x.key)}" style="margin-top:4px">
      <span><b>${esc(x.text.charAt(0).toUpperCase() + x.text.slice(1))}</b><span class="small muted" style="display:block">${x.camp ? `«${esc(x.camp)}» · ` : ''}${esc(x.why)}</span></span></label>`).join('')}</div>
      <div class="row" style="margin-top:12px;gap:10px;flex-wrap:wrap"><button class="primary" data-act="pq.yes">Применить отмеченное</button><button class="small-btn" data-act="pq.no">Отмеченное — не надо</button></div>
      <p class="small muted" style="margin:8px 0 0">Цену цели и бюджет ничто из этого не меняет; всё записывается в «Что меняли».</p>` : ''}</div>`;
}
// Очередь предложений: всё, что приложение может сделать в кабинете само, — списком с галочками. Отмеченное — «Применить» или «Не надо».
function queueOf(a) {
  if(a.ui.busy || a.snap('stats')?.detailsPending || a.snap('stats')?.detailsError) return [];
  const c = a.ctx(), d = c.settings.direct || {}, main = a.snap('main') || {};
  let goalActs = [];
  goalActs = readyGoalActs(a);
  const M=pultModel(a), D=decisionsOf(a,M), log=logOf(a)||[];
  const eligible=new Set(M.rows.filter(r=>decisionAllowsReview(D,r,log,c.today)).map(r=>r.camp.id));
  const wbooks = c.data.w_books || [], extra = demo.on ? [] : [
    ...litTagItems({ main, code: c.settings.litTag?.code || '', late: !!litTagInfo(c.settings, c.today)?.late }),
    ...winnerQueryItems({ main, stats: a.snap('stats') || {}, goals: goalsOf(metrikaOf(c) || {}), eligible }),
    ...retargetItems({ main, goals: goalsOf(metrikaOf(c) || {}), saved: d.retarget || {}, allowNew: false, buys: Object.fromEntries(pultModel(a).rows.map((r) => [r.camp.id, r.stage?.buy7 ?? 0])) }),
    ...newAdItems({ main, bookOf: (camp) => { const b = bookOfCampaign(camp, main.ads || [], wbooks, campaignBookLinks(c)); return b ? wbooks.find((x) => x.id === b.id) : null; }, hits: (t, wb) => spoilerHits(t, spoilerList(wb)) }),
  ];
  return approvalQueue({ main, stats: a.snap('stats') || {}, on: { minus: true, places: true, fatigue: true }, today: c.today, goalActs, done: d.autoDone || [], no: d.queueNo || [], extra: extra.filter(x=>!['kwadd','newad'].includes(x.rule) || eligible.has(x.cid)) });
}
const pqPicked = () => new Set([...document.querySelectorAll('#pq input[data-pq]:checked')].map((x) => x.dataset.pq));
let pqBusy = false;
acts['pq.yes'] = async (d0, el) => {
  const a = window.__app, pick = pqPicked(), plan = queueOf(a).filter((x) => pick.has(x.key));
  if (!plan.length) { toast(pick.size ? 'Это предложение уже неактуально — обновите страницу' : 'Ничего не отмечено'); return false; }
  if (demo.on) { toast('Это пример данных — в настоящем кабинете действия выполнятся'); return false; }
  if (pqBusy) { toast('Уже отправляю в Директ — подождите'); return false; }
  pqBusy = true;
  // сразу видно, что нажалось (19.11.2026: «кнопка не нажимается» — ответа Директа не было видно); не дольше минуты
  const btn = el?.closest?.('button') || el; if (btn) { btn.disabled = true; btn.textContent = 'Отправляю в Директ…'; }
  try {
    const goals = plan.filter((x) => x.rule === 'goal');
    if (goals.length && !(await ask('Подтвердить смену цели в Яндекс Директе? ' + goals.map((x) => x.text).join('. '), 'Подтвердить смену цели'))) return false;
    const done = await execPlan(a, plan, 'app'), n = plan.filter((x) => done.includes(x.key)).length, d = a.ctx().settings.direct || {};
    if (done.length) await a.store.saveSettings({ direct: { ...d, autoDone: [...(d.autoDone || []), ...done].slice(-400) } });
    toast(n === plan.length ? `Готово: сделано ${n} — всё записано в «Что меняли»` : `Сделано ${n} из ${plan.length}. Остальное Директ не принял${lastPlanErrors[0] ? `: ${lastPlanErrors[0]}` : ''}`);
  } catch (e) { toast(`Не получилось: ${e.message || e}. Проверьте «Что меняли» чуть позже.`); }
  finally { pqBusy = false; if (btn?.isConnected) { btn.disabled = false; btn.textContent = 'Применить отмеченное'; } a.rerender(); }
  return false;
};
acts['pq.no'] = async () => {
  const a = window.__app, pick = [...pqPicked()], d = a.ctx().settings.direct || {}, was = d.queueNo || [];
  if (!pick.length) { toast('Ничего не отмечено'); return false; }
  await a.store.saveSettings({ direct: { ...d, queueNo: [...was, ...pick].slice(-400) } });
  toast(`Убрала ${pick.length} — больше не предложу`, { undo: () => a.store.saveSettings({ direct: { ...(a.ctx().settings.direct || {}), queueNo: was } }) });
};

// Когорты для нейросети (Logs API Метрики, js/cohorts.js): когда обновились или почему нет
function cohortLine(d) {
  if (!d.cohortsAt) return '';
  const when = new Date(d.cohortsAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return `<p class="small ${d.cohortsErr ? 'warnc' : 'muted'}" style="margin:10px 0 0">${d.cohortsErr ? `Когорты для нейросети не выгрузились (${esc(when)}): ${esc(d.cohortsErr)}` : `Когорты для нейросети обновлены ${esc(when)}`}</p>`;
}

// «Автоправила»: что приложение делает в кабинете само. Каждое — своей галочкой; цену цели и бюджет не меняет ни одно.
function autoCard(c) {
  const d = c.settings.direct || {}, on = d.auto || {};
  return `<div class="card"><h2>Контроль кампаний</h2>
    <p class="small muted">Изменения на основе отчётов доступны на вкладке «Диагноз» каждой кампании.</p>
    <label class="d-check" style="display:flex;gap:10px;align-items:flex-start;margin:10px 0"><input type="checkbox" data-chg="ar.set" data-k="watch"${on.watch ? ' checked' : ''}> <span><b>Круглосуточный сторож — письмо, если что-то сломалось</b><span class="small muted" style="display:block">${on.watch && d.watchInfo?.old ? 'Не включился: обновите программу сервиса писем (Мастерская → Сайт → Почта → «Скопировать программу») и поставьте галочку ещё раз.' : on.watch && d.watchInfo?.err ? esc('Сервис ответил: ' + d.watchInfo.err) : on.watch ? `Работает${d.watchInfo?.at ? ` · проверял ${new Date(d.watchInfo.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}${(d.watchInfo?.last || []).length ? ` · ${esc(d.watchInfo.last[0])}` : ''}` : 'Раз в 3 часа ваш сервис писем проверяет кампании и пишет, если показы пропали, кампания остановилась или объявление отклонено. Ключ Директа для этого хранится в вашем Яндекс Облаке.'}</span></span></label>
    </div>`;
}
changes['ar.set'] = async (v, el) => { const a = window.__app, d = a.ctx().settings.direct || {}; await a.store.saveSettings({ direct: { ...d, auto: { ...(d.auto || {}), [el.dataset.k]: !!el.checked } } }); if (el.dataset.k === 'watch') syncWatch(a, { force: true }).catch(() => {}); };
