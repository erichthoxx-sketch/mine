// Запуски из всех источников сразу — по каждой книге «в процессе»: план (direct.launches[id книги]), Мастерская (даты выкладки),
// сайт (старт подписки, ссылка на Литнет), Директ (кампания и её бюджет), Метрика автора (цели и доля «библиотека → покупка»),
// «Доходы» (доход с покупки). Общий для Рекламы, плана, конструктора и файла для нейросети.
import { loadSite } from '../../../js/sitepub.js';
import { addDays, buildPlan, planOverridesOf, outageSet } from '../../../js/calc.js';
import { totals, convTotal } from '../dcalc.js';
import { conversionEvidence } from '../evidence.js';
import { launchPlan, libraryGoal, buyGoal, launchesOf, budgetCheck } from '../launchcalc.js';
import { goalTotals30, royaltyPerSale } from '../mcalc.js';
import { metrikaOf } from './metrika.js';
import { demo } from '../demo.js';
import { bookOfCampaign, campaignBookLinks } from '../pult.js';
import { matchingSaleName } from '../bookeconomics.js';
import { campaignGoalEvidence } from '../portfolio.js';
import { landingId, sameLandingCampaigns } from '../attribution.js';

const site = { info: null, loading: false, at: 0 };
export function siteBooks(a) {
  if (!site.loading && (!site.info || Date.now() - site.at > 30 * 60000)) {
    site.loading = true;
    loadSite().then((x) => { site.info = x; site.at = Date.now(); a.rerender(); }).catch(() => {}).finally(() => { site.loading = false; });
  }
  return site.info?.books || [];
}

export function resolvedLaunches(a) {
  const c = a.ctx(), m = metrikaOf(c), t = c.today, mk = a.snap('mk'), lib = libraryGoal(m), buy = buyGoal(m);
  const tot = mk?.daily ? goalTotals30(mk.daily, addDays(t, -29), t) : null;
  const common = {
    today: t, wbooks: c.data.w_books || [], siteBooks: siteBooks(a), metrika: m,
    campaigns: demo.on ? [] : (a.snap('main')?.campaigns || []),
    royalty: null,
    // История переходов библиотека → покупка по одним и тем же читателям, не общие счетчики целей.
    cohorts: demo.on ? null : a.snap('cohorts'),
    mkTotals: tot ? { lib: lib ? tot.goals[lib.id] || 0 : 0, buy: buy ? tot.goals[buy.id] || 0 : 0 } : null,
  };
  // для проверки бюджета: цена клика — свой Директ за 30 дней (если кликов достаточно), доля «в библиотеку» — Метрика автора,
  // цели месяцев — «Доходы» (Финансы → цели, вместе с путём большой цели)
  const st = demo.on ? null : a.snap('stats'), d30 = st?.daily ? totals(st.daily, addDays(t, -29), t) : null;
  const s = c.settings, goals = Object.fromEntries(buildPlan({ startMonth: s.goalStart, startAmount: Number(s.goalAmount) || undefined, growth: s.goalGrowth != null ? Number(s.goalGrowth) / 100 : undefined, count: Number(s.goalMonths) || 13, overrides: planOverridesOf(s) }).map((x) => [x.month, x.plan]));
  const bx = { cpc: d30 && d30.clicks >= 50 ? d30.cpc : null, cpcSrc: 'ваш Директ за 30 дней', crLib: tot?.visits && lib ? (tot.goals[lib.id] || 0) / tot.visits : null, goals };
  // кампания запуска не выбрана — сама: та, чьи объявления ведут на эту книгу (идущая — первой)
  const main = demo.on ? null : a.snap('main'), camps = (main?.campaigns || []).filter((k) => k.state !== 'ARCHIVED').sort((x, y) => (y.state === 'ON') - (x.state === 'ON'));
  const links = campaignBookLinks(c);
  const autoCamp = (id) => camps.find((k) => bookOfCampaign(k, main?.ads || [], c.data.w_books || [], links)?.id === id)?.id || '';
  return launchesOf(c.settings, c.data.w_books || []).map(({ id, cfg }) => {
    const fl = cfg.campaignId ? cfg : { ...cfg, campaignId: autoCamp(id) };
    const name=matchingSaleName(fl.book,c.data.sales||[]), actual=name?royaltyPerSale(c.data.sales||[],t,{book:name}):null;
    const base = launchPlan({...fl,royalty:''},{...common,royalty:actual?.qty>0?actual.perSale:null});
    const skip = outageSet(c.data.days || []), from = addDays(t, -6);
    const dataValid = st && base.picked && campaignGoalEvidence(st, base.picked, m, base.buy?.id, from, t, t, { skip });
    const buy7 = dataValid ? convTotal(st.conv || [], from, t, base.picked.id, [String(base.buy.id)], skip) : null;
    const parallelBuy = !!base.buy && sameLandingCampaigns(landingId(base.bookUrl), camps, main?.ads || []).some(x => String(x.id) !== String(base.picked?.id) && x.state === 'ON' && String(x.goal) === String(base.buy.id));
    const plan = { ...base, buy7, purchaseDataReady: !!dataValid, parallelBuy };
    return { id, fl, m, plan, budget: budgetCheck(plan, bx) };
  });
}
// Один запуск: по id книги, по открытому плану (ui.launchId) или первый
export function resolvedLaunch(a, id = null) {
  const all = resolvedLaunches(a), want = String(id || a.ui.launchId || '');
  return all.find((x) => x.id === want) || all[0] || null;
}
export async function saveLaunch(a, id, patch) {
  const d = a.ctx().settings.direct || {}, cur = resolvedLaunch(a, id);
  if (!cur) return;
  await a.store.saveSettings({ direct: { ...d, launches: { ...(d.launches || {}), [cur.id]: { ...cur.fl, ...patch } } } });
}
// Цель не переключаем только из-за даты подписки: требуется 10 рекламных покупок за 7 дней.
export const launchGoal = (plan) => (plan.phase === 'paid' && plan.purchaseDataReady && plan.buy7 >= 10 ? plan.buy : plan.lib || plan.buy) || null;

// Смена цели допускается только после достоверных 10 покупок за 7 дней; кнопка ручная.
export function goalSwitch(plan) {
  const k = plan?.picked, buy = plan?.buy;
  if (!plan || plan.parallelBuy || plan.phase !== 'paid' || !plan.purchaseDataReady || plan.buy7 < 10 || !k || !buy || !k.goal || Number(k.goal) === Number(buy.id)) return null;
  return { do: 'goal', campaign: k.id, goal: Number(buy.id), goalName: buy.name, why: 'достигнуто 10+ подтвержденных покупок за неделю; перед сменой вручную проверить цену цели и бюджет' };
}
