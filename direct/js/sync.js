// Загрузка данных из Директа в базу (коллекция d_snap) и применение изменений.
// d_snap/main  — кампании, группы, фразы, объявления;  d_snap/stats — расход по дням, фразы и запросы за 30 дней.
// Расход связанных кампаний уходит в «Доходы» недельными отчётами (там считается окупаемость).
import { call, report, metrika } from './api.js';
import { MICRO, dailyRows, mergeDaily, adRows, mergeAdDaily, toRequest, resultOf, describe, convRows, kwConvRows, queryConvRows, metrikaRows, withGoal, moneyOf, withLitref } from './dcalc.js';
import { demoSnapshot, demoMetrikaSnap, demoSiteSnap, isDemo, snap, putSnap, putLog } from './demo.js';
import { todayISO, addDays, weekStart, bookIdFor } from '../../js/calc.js';
import { segRows } from './diagnose.js';
import { requireGoalCoverage } from './dcalc.js';
import { matchingSaleName } from './bookeconomics.js';
import { bookOfCampaign, campaignBookLinks } from './pult.js';
import { strategyTarget } from './strategy-target.js';
import { campaignBudget } from './campaign-budget.js';
import { refreshIdentity, assertRefreshIdentity } from './refresh-identity.js';
import { SESSION_METRICS, goalMetric, mkRows, SITE_COUNTER, siteGoalIds } from './mcalc.js';
import { reportId } from '../../js/parse.js';
import { uid } from '../../js/ui.js';

const rub = (micros) => (micros == null ? null : Math.round(micros / MICRO * 100) / 100);

// Запрос с запасным вариантом: если Директ не принял расширенные поля — повторяем с основными
// Чтение — через API v501: единые перфоманс-кампании (ЕПК) API v5 не отдаёт совсем, v501 отдаёт и их, и обычные
const V = 'v501';
async function getSafe(s, service, full, basic) {
  try { return await call(s, service, 'get', full, 2, undefined, V); } catch (e) { if (e.transient || e.code === 53 || e.code === 58 || e.code === 513 || !basic) throw e; return call(s, service, 'get', basic, 2, undefined, V); }
}

export async function refresh(app, { onStep = () => {}, forceDetails = true } = {}) {
  const s = app.ctx().settings, identity=refreshIdentity(app);
  if (isDemo()) { await putSnap(app, [...demoSnapshot(todayISO()), demoMetrikaSnap(todayISO()), demoSiteSnap(todayISO())]); return; }
  const today = todayISO();
  onStep('Кампании…');
  const BASE = ['Id', 'Name', 'State', 'Status', 'StartDate', 'DailyBudget', 'NegativeKeywords', 'Type', 'EndDate', 'ExcludedSites'];
  // счётчики Метрики и приоритетные цели кампании; если Директ не примет — без них, потом совсем просто
  let cr;
  try { cr = await call(s, 'campaigns', 'get', { SelectionCriteria: {}, FieldNames: BASE, TextCampaignFieldNames: ['BiddingStrategy', 'CounterIds', 'PriorityGoals'], UnifiedCampaignFieldNames: ['BiddingStrategy', 'CounterIds', 'PriorityGoals', 'TrackingParams', 'PackageBiddingStrategy'] }, 2, undefined, V); } catch (e) {
    if (e.transient || [53, 58, 513].includes(e.code)) throw e;
    cr = await getSafe(s, 'campaigns', { SelectionCriteria: {}, FieldNames: BASE, TextCampaignFieldNames: ['BiddingStrategy'], UnifiedCampaignFieldNames: ['BiddingStrategy'] }, { SelectionCriteria: {}, FieldNames: BASE.slice(0, 7) });
  }
  // цель стратегии (если стратегия на конверсии)

  // бюджет стратегии: недельный или на период (деньги в API — в миллионных долях рубля)
  // цена цели в стратегии с оплатой за конверсии / средней ценой конверсии (₽)

  const campaigns = (cr.Campaigns || []).map((c) => {
    const x = c.TextCampaign || c.UnifiedCampaign || {}, st = x.BiddingStrategy || {}, target=strategyTarget(st,x.PriorityGoals?.Items||[]), cap=campaignBudget(c);
    return {
      id: c.Id, name: c.Name, state: c.State, status: c.Status, type: c.Type || '', start: c.StartDate || '',
      daily: rub(c.DailyBudget?.Amount), negatives: c.NegativeKeywords?.Items || [],
      ...(c.ExcludedSites===null?{excludedSites:[]}:Array.isArray(c.ExcludedSites?.Items)?{excludedSites:c.ExcludedSites.Items}:{}),
      strategy: { search: st.Search?.BiddingStrategyType || '', network: st.Network?.BiddingStrategyType || '' },
      ...(c.EndDate ? { end: c.EndDate } : {}),
      ...(target.goal ? { goal: target.goal } : {}),
      ...(target.cpa ? { cpa: target.cpa } : {}),
      ...(cap.budget ? { budget: cap.budget } : {}), budgetState: cap.state, ...(cap.increase>0?{budgetIncreasePercent:cap.increase}:{}),
      ...(x.CounterIds !== undefined ? { counters: x.CounterIds?.Items || [] } : {}),
      ...(c.UnifiedCampaign && x.TrackingParams !== undefined ? { track: x.TrackingParams || '' } : {}),
      ...(x.PriorityGoals !== undefined ? { priorityGoals: (x.PriorityGoals?.Items || []).map((g) => g.GoalId) } : {}),
    };
  });
  const cids = campaigns.filter((c) => c.state !== 'ARCHIVED').map((c) => c.id);
  const m = s.direct?.metrika || {}, goalIds = [...new Set([...campaigns.map((c) => c.goal).filter(Boolean).map(String), ...(m.goals || []).map((g) => String(g.id))])].slice(0, 10);
  const old = snap(app, 'stats');
  const assertCurrent = () => assertRefreshIdentity(identity,refreshIdentity(app));
  const coreAt=new Date().toISOString(), previousMain=snap(app,'main')||{};
  // The campaign catalog is useful before impressions or any reporting data exist.
  assertCurrent();
  await putSnap(app,[{...previousMain,id:'main',at:coreAt,catalogAt:coreAt,sandbox:!!s.direct?.sandbox,campaigns,groups:previousMain.groups||[],keywords:previousMain.keywords||[],ads:previousMain.ads||[]}]);
  onStep('Расход по дням…');
  const from = old?.daily?.length && old.at && Date.parse(old.at) > Date.now() - 23 * 86400000
    ? weekStart(addDays(today, -29)) : weekStart(addDays(today, -89));
  const day = await report(s, { name: 'days', fields: ['Date', 'CampaignId', 'CampaignName', 'Impressions', 'Clicks', 'Cost'], from, to: today });
  const daily = mergeDaily(old?.daily || [], dailyRows(day), 400, today, from);
  const spendFrom = old?.spendFrom && old.spendTo >= addDays(from, -1) && old.spendFrom < from ? [old.spendFrom, addDays(today,-400)].sort().at(-1) : from;
  const publishCore = async (patch={}) => {
    assertCurrent();
    await putSnap(app,[{...old,id:'stats',at:coreAt,daily,spendFrom,spendTo:today,
      mErr:'Обновление отчета по целям',queryGoalsReady:false,keywordGoalsReady:false,adGoalsAt:null,detailsPending:true,...patch}]);
  };
  await publishCore();
  let conv = old?.conv || [], mErr='', mAt=old?.mAt||null, convFrom=old?.convFrom||null, convTo=old?.convTo||null;
  let convMissing=old?.convMissing||[], measuredGoalIds=old?.goalIds||[];
  const sameGoals=[...measuredGoalIds].map(String).sort().join(',')===[...goalIds].sort().join(',');
  if(goalIds.length && cids.length) {
    try {
      onStep('Цели рекламы…');
      const cfrom=sameGoals&&convFrom&&convTo>=addDays(today,-28)?addDays(today,-29):addDays(today,-89);
      const raw=await report(s,{name:'conv',fields:['Date','CampaignId','Conversions'],from:cfrom,to:today,goals:goalIds,preserveMissingConversions:true});
      // Missing cells in an unrelated campaign/goal must not block all other measurements.
      const missing=raw.flatMap(r=>goalIds.filter(id=>!Object.keys(r).some(k=>k.startsWith('Conversions_'+id+'_')&&Number.isFinite(r[k])&&r[k]>=0)).map(goal=>({cid:r.CampaignId,date:r.Date,goal})));
      const prior=sameGoals?(old?.convMissing||[]):[];
      convMissing=[...prior.filter(r=>r.date<cfrom&&r.date>=addDays(today,-400)),...missing];
      conv=mergeDaily(sameGoals?conv:[],convRows(raw),400,today,cfrom);
      convFrom=sameGoals&&convFrom&&convTo>=addDays(cfrom,-1)&&convFrom<cfrom?[convFrom,addDays(today,-400)].sort().at(-1):cfrom;
      convTo=today;mAt=new Date().toISOString();measuredGoalIds=goalIds;
    } catch(e){mErr=e.message||String(e);}
  } else {mErr='Нет выбранных целей или активных кампаний.';}
  await publishCore({conv,mErr,mAt,convFrom,convTo,goalIds:measuredGoalIds,convMissing});
  // Доходы не зависят от загрузки подробных отчетов. Не пишем в неполную базу.
  let incomeAt=old?.incomeAt||null,incomeError='';
  const sendIncome=async (ads, linkNew=false)=>{
    if(s.direct?.sandbox)return;
    try {
      assertCurrent();
      if(app.store.mode==='firebase'&&['campaigns','reports','sales','w_books'].some(k=>!app.store.loaded?.[k])) throw Error('Ожидается загрузка общей базы.');
      const links=linkNew?await autoLinkIncome(app,campaigns,ads,daily):app.ctx().settings.direct?.links||{};
      assertCurrent();await pushToIncome(app,daily,links,from);
      incomeAt=new Date().toISOString();incomeError='';
    } catch(e){incomeError=e.message||String(e);}
  };
  await sendIncome(previousMain.ads||[]);
  const detailDue=forceDetails||old?.spendTo!==today||campaigns.some(c=>!previousMain.campaigns?.some(p=>p.id===c.id))||!old?.detailsAt||Date.now()-Date.parse(old.detailsAt)>=60*60000||!sameGoals||!!old?.detailsError;
  if(!detailDue){
    await publishCore({conv,mErr,mAt,convFrom,convTo,goalIds:measuredGoalIds,convMissing,incomeAt,incomeError,detailsPending:false,detailsError:old?.detailsError||'',detailsAt:old.detailsAt,queryGoalsReady:!mErr&&!!old.queryGoalsReady,keywordGoalsReady:!mErr&&!!old.keywordGoalsReady,adGoalsAt:old.adGoalsAt||null});
    return;
  }
  let groups = [], keywords = [], ads = [], detailsError='';
  try { if (cids.length) {
    onStep('Группы и фразы…');
    groups = ((await getSafe(s, 'adgroups', { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'Name', 'CampaignId', 'NegativeKeywords'] },
      { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'Name', 'CampaignId'] })).AdGroups || [])
      .map((g) => ({ id: g.Id, name: g.Name, cid: g.CampaignId, negatives: g.NegativeKeywords?.Items || [] }));
    const kr = await getSafe(s, 'keywords',
      { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'Keyword', 'AdGroupId', 'CampaignId', 'Bid', 'State', 'Status'] },
      { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'Keyword', 'AdGroupId', 'CampaignId', 'State', 'Status'] });
    keywords = (kr.Keywords || []).map((k) => ({ id: k.Id, phrase: k.Keyword, gid: k.AdGroupId, cid: k.CampaignId, bid: rub(k.Bid), state: k.State, status: k.Status }));
    onStep('Объявления…');
    const ar = await getSafe(s, 'ads',
      { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'AdGroupId', 'CampaignId', 'State', 'Status', 'StatusClarification'], TextAdFieldNames: ['Title', 'Title2', 'Text', 'Href'] },
      { SelectionCriteria: { CampaignIds: cids }, FieldNames: ['Id', 'AdGroupId', 'CampaignId', 'State', 'Status'] });
    ads = (ar.Ads || []).map((a) => ({ id: a.Id, gid: a.AdGroupId, cid: a.CampaignId, state: a.State, status: a.Status, note: a.StatusClarification || '',
      title: a.TextAd?.Title || '', title2: a.TextAd?.Title2 || '', text: a.TextAd?.Text || '', href: a.TextAd?.Href || '' }));
  }
  } catch(e) { detailsError=e.message||String(e); console.warn('Группы и объявления:',e); const prev=snap(app,'main')||{}; groups=prev.groups||[];keywords=prev.keywords||[];ads=prev.ads||[]; }
  assertCurrent();
  await putSnap(app,[{id:'main',at:new Date().toISOString(),catalogAt:coreAt,sandbox:!!s.direct?.sandbox,campaigns,groups,keywords,ads}]);
  // по объявлениям и площадкам (поиск / сети) — чтобы заметить выгорание; сбой здесь не ломает загрузку
  let adDaily = old?.adDaily || [], adGoalsAt = null;
  try {
    onStep('Объявления по дням…');
    const afrom = adDaily.length ? addDays(today, -14) : addDays(today, -89);
    const adFields = ['Date', 'CampaignId', 'AdId', 'AdNetworkType', 'Impressions', 'Clicks', 'Cost'];
    let adReport;
    if (goalIds.length) {
      try { adReport = await report(s, { name: 'ads-goals', fields: [...adFields, 'Conversions'], goals: goalIds, preserveMissingConversions: true, from: afrom, to: today }); adGoalsAt = new Date().toISOString(); }
      catch (e) { if (e.transient) throw e; adReport = await report(s, { name: 'ads', fields: adFields, from: afrom, to: today }); }
    } else adReport = await report(s, { name: 'ads', fields: adFields, from: afrom, to: today });
    adDaily = mergeAdDaily(adDaily, adRows(adReport), 120, today, afrom);
  } catch (e) { console.warn('объявления', e); }
  onStep('Фразы и поисковые запросы…');
  let kw=old?.kw||{};
  try { const kwRows=await report(s,{name:'kw',fields:['CampaignId','CriterionId','Criterion','Impressions','Clicks','Cost']});kw={};for(const r of kwRows){const x=(kw[r.CriterionId]||={impr:0,clicks:0,cost:0});x.impr+=r.Impressions;x.clicks+=r.Clicks;x.cost=Math.round((x.cost+r.Cost)*100)/100;} } catch(e){console.warn('Фразы:',e);}
  let queries = [], queryGoalsReady = false, queryProtected = [];
  try {
    queries = (await report(s, { name: 'queries', type: 'SEARCH_QUERY_PERFORMANCE_REPORT', fields: ['Query', 'CampaignId', 'AdGroupId', 'Criterion', 'Impressions', 'Clicks', 'Cost'] }))
      .map((r) => ({ query: r.Query, cid: r.CampaignId, gid: r.AdGroupId, kw: r.Criterion, impr: r.Impressions, clicks: r.Clicks, cost: r.Cost }))
      .sort((a, b) => b.cost - a.cost).slice(0, 600);
  } catch (e) { console.warn('запросы', e); } // у кампаний только в сетях отчёта по запросам нет
  // Качество трафика: отдельный отчет по реальным площадкам и отказам (30 дней).
  // Не запрашиваем чаще раза в 6 часов: Директ ограничивает частоту API.
  // При ошибке сохраняем прежний отчет и дату его получения, без ложного «свежего» статуса.
  let placements = old?.placements || [], placementAt = old?.placementAt || null, placementErr = old?.placementErr || '';
  if (cids.length && (!placementAt || Date.now() - Date.parse(placementAt) > 6 * 3600000)) {
    try {
      onStep('Качество трафика: площадки…');
      const baseFields = ['CampaignId', 'Placement', 'AdNetworkType', 'Impressions', 'Clicks', 'Cost', 'BounceRate'];
      // Сначала пытаемся получить конверсии по каждой площадке; если API их не даёт,
      // показываем старый отчёт, но НЕ разрешаем автоматическое исключение.
      if (goalIds.length) {
        try { placements = await report(s, { name: 'traffic-placements-goals', fields: [...baseFields, 'Conversions'], goals: goalIds, preserveMissingConversions: true, from: addDays(today, -29), to: today }); }
        catch (e) {
          if (e.transient) throw e;
          placements = await report(s, { name: 'traffic-placements', fields: baseFields, from: addDays(today, -29), to: today });
          placementErr = 'Яндекс не отдал конверсии по площадкам: автоисключение приостановлено.';
        }
      } else {
        placements = await report(s, { name: 'traffic-placements', fields: baseFields, from: addDays(today, -29), to: today });
        placementErr = 'В Метрике не выбраны цели: автоисключение площадок недоступно.';
      }
      if (goalIds.length && placements.some((r) => Object.keys(r).some((k) => /^Conversions_/.test(k)))) placementErr = '';
      placementAt = new Date().toISOString();
    } catch (e) {
      placementErr = 'Директ не отдал отчет по площадкам: ' + (e.message || String(e));
      console.warn(placementErr);
    }
  }
  // Кто кликает и добавляет: устройство, пол, возраст, поиск/сети за 30 дней (для «Диагноза» кампании) — раз в 6 часов, как площадки.
  // Не вышло — остаётся прошлый отчёт, остальное не страдает.
  let segments = old?.segments || [], segAt = old?.segAt || null, segErr = old?.segErr || '';
  if (cids.length && (!segAt || Date.now() - Date.parse(segAt) > 6 * 3600000)) {
    try {
      onStep('Кто кликает: устройства, пол, возраст…');
      const f = ['CampaignId', 'AdNetworkType', 'Device', 'Gender', 'Age', 'Impressions', 'Clicks', 'Cost'];
      const raw = goalIds.length ? await report(s, { name: 'segments-goals', fields: [...f, 'Conversions'], goals: goalIds, preserveMissingConversions: true, from: addDays(today, -29), to: today })
        : await report(s, { name: 'segments', fields: f, from: addDays(today, -29), to: today });
      segments = segRows(raw); segAt = new Date().toISOString(); segErr = '';
    } catch (e) { segErr = e.message || String(e); console.warn('сегменты:', e); }
  }
  // Цели Метрики: конверсии по дням и по фразам (Директ считает их сам) + поведение на странице книги.
  // Любая неудача здесь не ломает загрузку: остаются прошлые данные, причина — в mErr
  // цели из настроек Метрики + цели стратегий кампаний (за них платим — их и считаем)
  let kwConv={}, mrows=old?.mrows||[], mrowsErr='', mrowsAt=old?.mrowsAt||null, keywordGoalsReady=false;
  if (goalIds.length && cids.length && !mErr) {
      try {
        kwConv = kwConvRows(await report(s, { name: 'kwconv', fields: ['CriterionId', 'Conversions'], goals: goalIds }));
        keywordGoalsReady = true;
      } catch (e) { console.warn('конверсии по фразам', e); }
      // какие поисковые запросы приводят к добавлениям и покупкам (отдельно: не вышло — остальное не страдает)
      if (queries.length) try {
        const raw = requireGoalCoverage(await report(s, { name: 'qconv', type: 'SEARCH_QUERY_PERFORMANCE_REPORT', fields: ['Query', 'CampaignId', 'Conversions'], goals: goalIds, preserveMissingConversions: true }), goalIds);
        const qc = queryConvRows(raw), measured = new Set(raw.map(r => `${r.CampaignId}|${String(r.Query || '').toLowerCase()}`));
        queryProtected = raw.filter(r => Object.keys(r).some(k => /^Conversions_/.test(k) && r[k] > 0)).map(r => ({ cid: r.CampaignId, query: r.Query }));
        queryGoalsReady = true;
        queries = queries.map((q) => { const key = `${q.cid}|${String(q.query || '').toLowerCase()}`; return { ...q, goalMeasured: measured.has(key), ...(qc[key] ? { conv: qc[key] } : {}) }; });
      } catch (e) { console.warn('конверсии по запросам', e); }
  }
  if (m.counterId) {
    try {
      onStep('Метрика: что делают на странице книги…');
      mrows = metrikaRows(await metrika(s, 'stat/v1/data', { ids: m.counterId, metrics: 'ym:s:visits,ym:s:bounceRate,ym:s:pageDepth,ym:s:avgVisitDurationSeconds', dimensions: 'ym:s:lastsignDirectClickOrder', date1: '30daysAgo', date2: 'today', limit: 100 }));
      mrowsAt = new Date().toISOString();
    } catch (e) { mrowsErr = e.message || String(e); }
  }
  assertCurrent();
  await sendIncome(ads,!detailsError);
  assertCurrent();
  const at = coreAt;
  await putSnap(app, [
    { id: 'main', at, catalogAt:coreAt, sandbox: !!s.direct?.sandbox, campaigns, groups, keywords, ads },
    { id: 'stats', at, daily, spendFrom, spendTo: today, detailsPending:false, detailsError, detailsAt:new Date().toISOString(), adDaily, adGoalsAt, kw, queries, conv, kwConv, mrows, mrowsErr, mrowsAt, mErr, mAt, convFrom, convTo, goalIds:measuredGoalIds, convMissing, keywordGoalsReady, queryGoalsReady, queryProtected, placements, placementAt, placementErr, segments, segAt, segErr, incomeAt, incomeError },
  ]);
}

// Директ → «Доходы» сам (12.11.2026, «чтобы всё со всем синхронизировалось»): у кампании Директа с расходом появляется своя кампания
// в «Доходах» (с книгой — по ссылке объявления), и расход по неделям уходит туда без ручной связи. Связь, которую владелица
// сама убрала («не связана» — пустое значение в links), не возвращаем.
export function incomeCampaignFor(camp, ads = [], wbooks = [], sales = [], links = []) {
  const book = bookOfCampaign(camp, ads, wbooks, links);
  const sold = matchingSaleName(book?.title, sales);
  return { name: 'Директ: ' + (book?.title ? `«${book.title}»` : camp.name), bookId: sold || book?.title ? bookIdFor(sold || book.title) : '', scope: 'book', channel: 'own', start: camp.start || '', end: camp.end || '', budget: null, paidAt: '', baseMode: 'auto', src: 'direct' };
}
async function autoLinkIncome(app, campaigns, ads, daily) {
  const c = app.ctx(), d = c.settings.direct || {}, links = { ...(d.links || {}) };
  const bookLinks = campaignBookLinks(c);
  let changed = false;
  for (const camp of campaigns) {
    if (String(camp.id) in links) {
      const existing = (c.data.campaigns || []).find((x) => x.id === links[camp.id]);
      if (existing?.src === 'direct' && app.store.patch) {
        const linked = incomeCampaignFor(camp, ads, c.data.w_books, c.data.sales, bookLinks);
        const inferred = incomeCampaignFor(camp, ads, c.data.w_books, [], bookLinks);
        const patch = {};
        if (linked.bookId && existing.bookId !== linked.bookId && (!existing.bookId || existing.bookId === inferred.bookId)) {
          patch.bookId = linked.bookId;
          patch.scope = 'book';
        }
        if (camp.end && !existing.end) patch.end = camp.end;
        if (Object.keys(patch).length) await app.store.patch('campaigns', existing.id, patch);
      }
      continue;
    }
    if (!daily.some((x) => x.cid === camp.id && x.cost > 0)) continue;
    const id = 'direct_' + camp.id;
    if (!(c.data.campaigns || []).some((x) => x.id === id)) await app.store.put('campaigns', { id, ...incomeCampaignFor(camp, ads, c.data.w_books, c.data.sales, bookLinks), start: camp.start || c.today });
    links[camp.id] = id; changed = true;
  }
  if (changed) await app.store.saveSettings({ direct: { ...(app.ctx().settings.direct || {}), links: { ...links, ...(app.ctx().settings.direct?.links || {}) } } });
  return app.ctx().settings.direct?.links || links;
}

// Связанные кампании → недельные отчёты в «Доходах» (расход, показы, клики): там видно, окупается ли реклама
export async function pushToIncome(app, daily, links = app.ctx().settings.direct?.links || {}, replaceFrom = null) {
  const c = app.ctx();
  if (c.settings.direct?.sandbox) return;
  const items = [], issues = new Set();
  const targets=Object.values(links).filter(Boolean);
  const blocked = new Set(targets.filter((id,i)=>targets.indexOf(id)!==i));
  for(const id of blocked)issues.add('Несколько кампаний Яндекса связаны с одной записью в «Доходах»: '+id);
  for (const [dcid, incomeId] of Object.entries(links)) {
    if(blocked.has(incomeId))continue;
    if (!incomeId || (!(c.data.campaigns || []).some((k) => k.id === incomeId) && incomeId !== 'direct_' + dcid)) continue;
    const weeks = {};
    for (const x of daily) {
      if (String(x.cid) !== String(dcid)) continue;
      const w = weekStart(x.date), r = (weeks[w] ||= { start: w, end: x.date, spend: 0, impressions: 0, clicks: 0, dailySpend: {} });
      if (x.date > r.end) r.end = x.date;
      r.spend += x.cost; r.dailySpend[x.date] = x.cost; r.impressions += x.impr; r.clicks += x.clicks;
    }
    for (const r of Object.values(weeks)) {
      if(replaceFrom&&r.start<replaceFrom)continue;
      // Exact coverage from a freshly requested full week, including days with no spend.
      if(replaceFrom)r.end=[addDays(r.start,6),c.today].sort()[0];
      const manual=c.data.reports.find(x=>x.campaignId===incomeId&&x.src!=='direct'&&x.start<=r.end&&x.end>=r.start);
      if(manual){issues.add('Ручной отчёт пересекается с данными Яндекса: '+r.start+' — '+r.end+' ('+incomeId+').');continue;}
      const prior=c.data.reports.find(x=>x.id===reportId(incomeId,r.start));
      if(prior?.directCampaignId&&String(prior.directCampaignId)!==String(dcid)){issues.add('Отчёт относится к другой кампании Яндекса: '+incomeId);continue;}
      if (!r.spend && !r.impressions && !c.data.reports.some((x) => x.id === reportId(incomeId, r.start) && x.src === 'direct')) continue;
      items.push({ id: reportId(incomeId, r.start), campaignId: incomeId, start: r.start, end: r.end, spend: Math.round(r.spend * 100) / 100, impressions: r.impressions, clicks: r.clicks, dailySpend: r.dailySpend, src: 'direct', directCampaignId: String(dcid) });
    }
  }
  if (replaceFrom) for (const r of c.data.reports) {
    if (r.src === 'direct' && r.start >= replaceFrom && r.end <= c.today && targets.includes(r.campaignId) && !blocked.has(r.campaignId) && (r.spend || r.impressions || r.clicks || !r.dailySpend) && !items.some((x) => x.id === r.id)) {
      const dcid=Object.keys(links).find(k=>links[k]===r.campaignId);
      if(r.directCampaignId&&String(r.directCampaignId)!==dcid){issues.add('Отчёт относится к другой кампании Яндекса: '+r.campaignId);continue;}
      if(daily.some(x=>String(x.cid)===dcid&&x.date>=r.start&&x.date<=addDays(r.start,6)))continue;
      if(c.data.reports.some(x=>x.campaignId===r.campaignId&&x.src!=='direct'&&x.start<=r.end&&x.end>=r.start))continue;
      items.push({ ...r, end:[addDays(r.start,6),c.today].sort()[0], spend: 0, clicks: 0, impressions: 0, dailySpend: {},directCampaignId:dcid });
    }
  }
  const same = (a, b) => a && a.directCampaignId === b.directCampaignId && a.end === b.end && a.spend === b.spend && a.clicks === b.clicks && a.impressions === b.impressions && JSON.stringify(a.dailySpend) === JSON.stringify(b.dailySpend);
  const changed = items.filter((x) => !same(c.data.reports.find((r) => r.id === x.id), x));
  if (changed.length) await app.store.putMany('reports', changed);
  if(issues.size)throw Error([...issues].join(' '));
}

// Имена для понятных описаний действий
export function namesOf(main) {
  const by = (arr, f) => Object.fromEntries((arr || []).map((x) => [x.id, f(x)]));
  return { campaigns: by(main?.campaigns, (x) => x.name), keywords: by(main?.keywords, (x) => x.phrase), groups: by(main?.groups, (x) => x.name), ads: by(main?.ads, (x) => x.title) };
}

// Применить одно действие. by — 'app' (нажала в приложении) или 'ai' (из плана ИИ)
export async function apply(app, a, { by = 'app' } = {}) {
  const s = app.ctx().settings, main = snap(app, 'main') || { campaigns: [], keywords: [], ads: [], groups: [] };
  const text = describe(a, namesOf(main));
  let negatives = main.campaigns.find((x) => x.id === a.campaign)?.negatives || [];
  let out = { ok: 1, errors: [], warnings: [] };
  if (!isDemo()) {
    // минус-фразы перечитываем прямо перед записью: вдруг их меняли в кабинете
    if (a.do === 'minus' || a.do === 'unminus') {
      const r = await call(s, 'campaigns', 'get', { SelectionCriteria: { Ids: [a.campaign] }, FieldNames: ['Id', 'NegativeKeywords'] }, 2, undefined, V);
      negatives = r.Campaigns?.[0]?.NegativeKeywords?.Items || [];
    }
    const camp = main.campaigns.find((x) => x.id === a.campaign) || {};
    if (a.do === 'tracking') {
      // «Параметры URL» есть у ЕПК; читаем текущие и меняем в них только utm_litref
      const r = await call(s, 'campaigns', 'get', { SelectionCriteria: { Ids: [a.campaign] }, FieldNames: ['Id', 'Type'], UnifiedCampaignFieldNames: ['TrackingParams'] }, 2, undefined, 'v501');
      const raw = r.Campaigns?.[0];
      if (!raw?.UnifiedCampaign) throw new Error('«Параметры URL» есть только у Единой перфоманс-кампании — в этой кампании метку меняют в кабинете Директа');
      const params = withLitref(raw.UnifiedCampaign.TrackingParams || '', a.tag);
      out = resultOf(await call(s, 'campaigns', 'update', { Campaigns: [{ Id: a.campaign, UnifiedCampaign: { TrackingParams: params } }] }, 0, undefined, 'v501'), 'UpdateResults');
    } else if (a.do === 'goal') {
      // стратегию читаем прямо перед записью и отправляем обратно целиком — меняется только цель; потом сверяем деньги
      const get = () => call(s, 'campaigns', 'get', { SelectionCriteria: { Ids: [a.campaign] }, FieldNames: ['Id', 'Type'], TextCampaignFieldNames: ['BiddingStrategy'], UnifiedCampaignFieldNames: ['BiddingStrategy'] }, 2, undefined, V).then((r) => r.Campaigns?.[0]);
      const raw = await get(), g = withGoal(raw, a.goal);
      const before = moneyOf(g.strategy);
      out = resultOf(await call(s, 'campaigns', 'update', g.params, 0, undefined, g.key === 'UnifiedCampaign' ? 'v501' : 'v5'), 'UpdateResults');
      if (!out.errors.length) {
        const after = moneyOf(withGoal(await get(), a.goal).strategy);
        if (JSON.stringify(after) !== JSON.stringify(before)) out.warnings.push('после смены цели денежные настройки стратегии отличаются от прежних — проверьте кампанию в кабинете');
      }
    } else {
      const q = toRequest(a, { negatives, counters: camp.counters || [], campType: camp.type });
      out = resultOf(await call(s, q.service, q.method, q.params), q.key);
    }
  }
  if (!out.errors.length) await putSnap(app, [patchSnap(main, a, negatives)]);
  await putLog(app, { id: 'l' + uid(), at: new Date().toISOString(), by, do: a.do, cid: cidOf(main, a), text, why: a.why || '', ok: !out.errors.length, errors: out.errors, warnings: out.warnings, ...(isDemo() ? { demo: true } : {}) });
  return { ...out, text };
}

// К какой кампании относится действие (для разбора «что изменилось после правки»)
export function cidOf(main, a) {
  if (a.campaign) return a.campaign;
  if (a.do === 'bid') return main.keywords.find((x) => x.id === a.keyword)?.cid ?? null;
  if (a.do === 'keywords') return main.groups.find((x) => x.id === a.group)?.cid ?? null;
  if (a.target === 'campaign') return a.ids[0];
  const list = a.target === 'keyword' ? main.keywords : main.ads;
  return list.find((x) => x.id === a.ids?.[0])?.cid ?? null;
}

// Сразу показать изменение в приложении, не дожидаясь следующей загрузки
function patchSnap(main, a, negatives) {
  const m = JSON.parse(JSON.stringify(main));
  const camp = m.campaigns.find((x) => x.id === a.campaign);
  if (a.do === 'minus' && camp) camp.negatives = toRequest(a, { negatives }).items;
  if (a.do === 'unminus' && camp) camp.negatives = toRequest(a, { negatives }).items;
  if (a.do === 'pause' || a.do === 'resume') {
    const list = { campaign: m.campaigns, keyword: m.keywords, ad: m.ads }[a.target];
    for (const x of list) if (a.ids.includes(x.id)) x.state = a.do === 'pause' ? 'SUSPENDED' : 'ON';
  }
  if (a.do === 'bid') { const k = m.keywords.find((x) => x.id === a.keyword); if (k) k.bid = a.rub; }
  if (a.do === 'goal' && camp) camp.goal = Number(a.goal);
  if (a.do === 'counter' && camp) camp.counters = toRequest(a, { counters: camp.counters || [], campType: camp.type }).items;
  if (a.do === 'keywords') {
    const g = m.groups.find((x) => x.id === a.group);
    for (const p of a.phrases) m.keywords.push({ id: -Date.now() - m.keywords.length, phrase: p, gid: a.group, cid: g?.cid, bid: null, state: 'ON', status: 'DRAFT' });
  }
  return m;
}

// ---------- Метрика сама по себе (работает, даже пока Директ не подключён или отказывает) ----------
// d_snap/mk: по дням за 8 недель, источники, детальные источники, устройства, страницы входа — за 30 дней
export async function refreshMetrika(app, {forceDetails=true}={}) {
  const s = app.ctx().settings, m = s.direct?.metrika, identity=refreshIdentity(app);
  if (isDemo()) { await putSnap(app, [demoMetrikaSnap(todayISO())]); return; }
  if (!m?.counterId || !s.directToken) return;
  const goals = (m.goals || []).map((g) => g.id).slice(0, 10);
  const metrics = [...SESSION_METRICS, ...goals.map(goalMetric)].join(',');
  const today = todayISO(), errors = [];
  const get = async (dimensions, from, limit = 100, sort = '-ym:s:visits', filters = '') => {
    try {
      return mkRows(await metrika(s, 'stat/v1/data', { ids: m.counterId, metrics, dimensions, date1: from, date2: today, limit, sort, lang: 'ru', accuracy: 'full', ...(filters ? { filters } : {}) }), goals);
    } catch (e) { errors.push(e.message); if (e.transient) throw e; return null; }
  };
  const d30 = addDays(today, -29);
  const daily = await get('ym:s:date', addDays(today, -55), 100, 'ym:s:date');
  const prior=snap(app,'mk')||{};
  const sameCounter=String(prior.counterId)===String(m.counterId);
  const base=sameCounter?prior:{};
  const check=()=>assertRefreshIdentity(identity,refreshIdentity(app));
  check();
  const at=daily!==null?new Date().toISOString():base.at||null;
  const sameGoals=JSON.stringify((base.goals||[]).map(String).sort())===JSON.stringify(goals.map(String).sort());
  if(daily!==null) await putSnap(app,[{...(sameGoals?base:{}),id:'mk',at,counterId:m.counterId,goals,daily,errors:[]}]);
  if(!forceDetails && sameGoals && base.detailsAt && Date.now()-Date.parse(base.detailsAt)<60*60000 && daily!==null)return;
  const sources = await get('ym:s:lastTrafficSource', d30, 20);
  const engines = await get('ym:s:lastSourceEngine', d30, 30);
  const devices = await get('ym:s:deviceCategory', d30, 10);
  const hours = await get('ym:s:hour', d30, 24, 'ym:s:hour'); // по часам — когда показывать рекламу (timePlan)
  const pages = await get('ym:s:startURL', d30, 500); // все книги, не только самые посещаемые (адреса с метками — отдельные строки)
  const d90 = addDays(today, -89); // метки и ссылки — за 90 дней: размещение часто идёт дольше месяца
  const utm = await get('ym:s:lastUTMSource,ym:s:lastUTMMedium,ym:s:lastUTMCampaign,ym:s:lastUTMContent', d90, 100);
  // ссылки для продвижения Литнета: страница входа с ?utm_litref=…
  const litref = await get('ym:s:startURL', d90, 500, '-ym:s:visits', "ym:s:startURL=@'utm_litref'");
  // права на счётчик (own — свой, edit — можно менять, view — только смотреть): от них зависит, можно ли включить фильтры
  let perm = null;
  try { perm = (await metrika(s, `management/v1/counter/${m.counterId}`, {})).counter?.permission || null; } catch { /* не важно */ }
  check();
  if(daily===null){await putSnap(app,[{...base,id:'mk',counterId:m.counterId,errors}]);return;}
  const old = sameGoals?base:{};
  await putSnap(app, [{ id: 'mk', at, detailsAt:errors.length?old.detailsAt||null:new Date().toISOString(), counterId: m.counterId, goals, perm: perm ?? old.perm ?? null, daily: daily ?? old.daily ?? [], sources: sources ?? old.sources ?? [], engines: engines ?? old.engines ?? [], devices: devices ?? old.devices ?? [], hours: hours ?? old.hours ?? [], pages: pages ?? old.pages ?? [], utm: utm ?? old.utm ?? [], litref: litref ?? old.litref ?? [], errors }]);
}

// Сайт автора: свой счётчик Метрики (тот же вход Яндекса). Цели сайта находятся по идентификаторам read, subscribe…
export async function refreshSite(app) {
  const s = app.ctx().settings;
  if (isDemo()) { await putSnap(app, [demoSiteSnap(todayISO())]); return; }
  if (!s.directToken || !s.direct?.proxy) return;
  const id = String(s.direct?.siteCounter || SITE_COUNTER), today = todayISO(), errors = [];
  let goalIds = {};
  try { goalIds = siteGoalIds((await metrika(s, `management/v1/counter/${id}/goals`)).goals || []); } catch (e) { errors.push(e.message); if (e.transient) throw e; }
  const goals = Object.values(goalIds);
  const metrics = [...SESSION_METRICS, ...goals.map(goalMetric)].join(',');
  const get = async (dimensions, from, limit = 50, sort = '-ym:s:visits') => {
    try { return mkRows(await metrika(s, 'stat/v1/data', { ids: id, metrics, dimensions, date1: from, date2: today, limit, sort, lang: 'ru', accuracy: 'full' }), goals); }
    catch (e) { errors.push(e.message); if (e.transient) throw e; return null; }
  };
  const d30 = addDays(today, -29);
  const daily = await get('ym:s:date', d30, 100, 'ym:s:date');
  const sources = await get('ym:s:lastTrafficSource', d30, 20);
  const refs = await get('ym:s:lastSourceEngine', d30, 20);
  const pages = await get('ym:s:startURL', d30, 100);
  // реклама на сайт: визиты и цели сайта по кампаниям Директа и по меткам UTM
  const direct = await get('ym:s:lastsignDirectClickOrder', d30, 50);
  const utm = await get('ym:s:lastUTMSource,ym:s:lastUTMCampaign', d30, 50);
  const old = snap(app, 'site') || {};
  await putSnap(app, [{ id: 'site', at: new Date().toISOString(), counterId: id, goalIds, daily: daily ?? old.daily ?? [], sources: sources ?? old.sources ?? [], refs: refs ?? old.refs ?? [], pages: pages ?? old.pages ?? [], direct: direct ?? old.direct ?? [], utm: utm ?? old.utm ?? [], errors }]);
}

// ---------- автоправила: выполнить включённые (direct/js/autorules.js) ----------
// Площадки: читаем «Запрещённые площадки» кампании прямо перед записью и дописываем новые (остальные настройки не трогаем).
async function excludePlaces(app, cid, places) {
  const s = app.ctx().settings;
  const r = await call(s, 'campaigns', 'get', { SelectionCriteria: { Ids: [cid] }, FieldNames: ['Id', 'Name', 'ExcludedSites'] }, 2, undefined, 'v501');
  const camp = (r.Campaigns || [])[0];
  if (!camp) throw new Error('кампания не найдена');
  const cur = camp.ExcludedSites?.Items || [], next = [...new Set([...cur, ...places])];
  if (next.length === cur.length) return { name: camp.Name, errors: [] };
  const u = await call(s, 'campaigns', 'update', { Campaigns: [{ Id: cid, ExcludedSites: { Items: next } }] }, 0, undefined, 'v501');
  return { name: camp.Name, errors: (u.UpdateResults || []).flatMap((x) => (x.Errors || []).map((e) => e.Details || e.Message)) };
}
// Выполнить пункты плана (автоправила — by 'auto'; одобренное в очереди Пульта — by 'app'); возвращает ключи сделанного
export const lastPlanErrors = [];
export async function execPlan(app, plan, by = 'auto') {
  const done = [];
  lastPlanErrors.length = 0;
  // Legacy autoPlan must never become an unattended write path again.
  if (by !== 'app') { lastPlanErrors.push('План применяется только после ручного подтверждения.'); return done; }
  if (!isDemo() && app.ctx().settings.direct?.sandbox) { lastPlanErrors.push('План недоступен в песочнице.'); return done; }
  for (const p of plan) {
    try {
      if (p.act) { const r = await apply(app, p.act, { by }); if (r?.errors?.length) continue; }
      else if (p.rule === 'places') {
        const r = await excludePlaces(app, p.cid, p.places);
        await putLog(app, { id: 'l' + uid(), at: new Date().toISOString(), by, do: 'exclude', cid: p.cid, text: `Кампания «${r.name}»: исключены площадки ${p.places.join(', ')}`, why: (by === 'auto' ? 'автоправило: ' : '') + 'Проверить отчет: 150+ кликов, 85%+ отказов и отсутствие зарегистрированных целей', ok: !r.errors.length, errors: r.errors, warnings: [] });
        if (r.errors.length) continue;
      }
      else if (p.rule === 'unretarget') {
        const s0 = app.ctx().settings, d0 = s0.direct || {};
        const g = await call(s0, 'audiencetargets', 'get', { SelectionCriteria: { AdGroupIds: [Number(p.gid)], RetargetingListIds: [Number(p.listId)] }, FieldNames: ['Id'] }, 1, undefined, 'v5');
        const ids = (g?.AudienceTargets || []).map((x) => x.Id);
        let errors = [];
        if (ids.length) { const r = await call(s0, 'audiencetargets', 'delete', { SelectionCriteria: { Ids: ids } }, 0, undefined, 'v5'); errors = (r?.DeleteResults || []).flatMap((x) => (x.Errors || []).map((e) => e.Details || e.Message)); }
        await putLog(app, { id: 'l' + uid(), at: new Date().toISOString(), by, do: 'unretarget', cid: p.cid || null, text: 'Аудитория «добавили, но не купили» убрана из группы', why: p.why || '', ok: !errors.length, errors, warnings: [] });
        if (errors.length) { lastPlanErrors.push('Аудитория не убрана: ' + errors.join('; ')); continue; }
        await app.store.saveSettings({ direct: { ...d0, retarget: { ...(d0.retarget || {}), groups: ((d0.retarget || {}).groups || []).filter((x) => String(x) !== String(p.gid)) } } });
      }
      else if (p.rule === 'audience' || p.rule === 'retarget' || p.rule === 'newad') {
        const s0 = app.ctx().settings, d0 = s0.direct || {}, errOf = (r) => (r?.AddResults || []).flatMap((x) => (x.Errors || []).map((e) => e.Details || e.Message));
        let r, text;
        if (p.rule === 'audience') {
          const { retargetRules } = await import('./autorules.js');
          r = await call(s0, 'retargetinglists', 'add', { RetargetingLists: [{ Type: 'RETARGETING', Name: 'Добавили в библиотеку, но не купили', Rules: retargetRules(p.lib, p.buy) }] }, 0, undefined, 'v5');
          const id = r?.AddResults?.[0]?.Id; text = 'Создана аудитория «Добавили в библиотеку, но не купили»';
          if (id) await app.store.saveSettings({ direct: { ...d0, retarget: { ...(d0.retarget || {}), listId: id, at: new Date().toISOString() } } });
        } else if (p.rule === 'retarget') {
          r = await call(s0, 'audiencetargets', 'add', { AudienceTargets: [{ AdGroupId: Number(p.gid), RetargetingListId: Number(p.listId), StrategyPriority: 'HIGH' }] }, 0, undefined, 'v5');
          text = 'Группа получила аудиторию «добавили, но не купили»';
          if (r?.AddResults?.[0]?.Id) await app.store.saveSettings({ direct: { ...d0, retarget: { ...(d0.retarget || {}), groups: [...((d0.retarget || {}).groups || []), p.gid] } } });
        } else {
          r = await call(s0, 'ads', 'add', { Ads: [{ AdGroupId: Number(p.gid), TextAd: p.ad }] }, 0, undefined, 'v501');
          const id = r?.AddResults?.[0]?.Id; text = `Новое объявление «${p.ad.Title}»`;
          if (id) { try { await call(s0, 'ads', 'moderate', { SelectionCriteria: { Ids: [id] } }, 0, undefined, 'v501'); } catch { /* отправит на модерацию сама в кабинете */ } }
        }
        const errors = errOf(r), ok = !errors.length && !!r?.AddResults?.[0]?.Id;
        await putLog(app, { id: 'l' + uid(), at: new Date().toISOString(), by, do: p.rule, cid: p.cid || null, text, why: p.why || '', ok, errors: ok ? [] : (errors.length ? errors : ['Директ не вернул номер созданного']), warnings: [] });
        if (!ok) { lastPlanErrors.push(`${text}: ${errors.join('; ') || 'Директ не вернул номер'}`); continue; }
      }
      done.push(p.key, ...(p.keys || []));
    } catch (e) { console.warn('Автоправило', p.rule, e); lastPlanErrors.push(String(e.message || e)); }
  }
  return done;
}
