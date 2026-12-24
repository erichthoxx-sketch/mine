// Портфель рекламы: контрольный план, не баланс счёта и не команда Директу.
import { addDays, monthEnd, weekStart } from '../../js/calc.js';
import { conversionEvidence, missingConversionsDuringSpend } from './evidence.js';
import { goalsOf, VAT } from './pult.js';
import { convTotal } from './dcalc.js';
const money = x => Math.round((x + Number.EPSILON) * 100) / 100;
export const validMonth = x => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(x || ''));
export function amountOrNull(x) {
  if (x == null || String(x).trim() === '') return null;
  const n = Number(String(x).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 100000000 ? money(n) : null;
}
export function normalizePortfolio(p = {}) {
  const allocations = {};
  for (const [id, raw] of Object.entries(p.allocations || {})) {
    const n = amountOrNull(raw);
    if (/^\d+$/.test(id) && n != null) allocations[id] = n;
  }
  return { own: amountOrNull(p.own), external: amountOrNull(p.external), allocations };
}
export function spendEvidence(stats = {}, from, to, { now = Date.now(), today } = {}) {
  if (from > to) return { ready: true, reason: 'Период ещё не начался.' };
  const at = Date.parse(stats.at || '');
  if (!Number.isFinite(at) || now - at > 36 * 3600000 || at - now > 3600000) return { ready: false, reason: 'Нет свежего отчёта о расходах.' };
  if (!stats.spendFrom || stats.spendFrom > from || !stats.spendTo || stats.spendTo < to) return { ready: false, reason: 'Расход обновлён по ' + (stats.spendTo || 'неизвестную дату') + '; нужен отчёт по ' + to + '.' };
  if (today && stats.spendTo > today) return { ready: false, reason: 'Даты отчёта не согласованы.' };
  return { ready: true, reason: '' };
}
// null means the requested goal and period are confirmed.
export function campaignGoalIssue(stats = {}, camp = {}, metrika = {}, goal, from, to, today, { skip = null, now = Date.now() } = {}) {
  if(!goal) return 'Цель не определена';
  if(!metrika.counterId) return 'Счётчик Метрики не выбран';
  if(!Array.isArray(camp.counters)) return 'API не вернул список счётчиков кампании';
  if(!camp.counters.map(String).includes(String(metrika.counterId))) return 'Счётчик автора не привязан к кампании';
  const ev=conversionEvidence(stats,today,{now,scoped:true});
  if(!ev.ready) return ev.reason;
  if(!stats.goalIds?.map(String).includes(String(goal))) return 'Цель отсутствует в отчёте';
  if(!stats.convFrom||stats.convFrom>from||!stats.convTo||stats.convTo<to) return 'Нет отчёта за весь период';
  if((stats.convMissing||[]).some(r=>String(r.cid)===String(camp.id)&&String(r.goal)===String(goal)&&r.date>=from&&r.date<=to)) return 'Яндекс вернул неполные значения этой цели';
  if(missingConversionsDuringSpend(stats.daily||[],from,to,skip,camp.id)) return 'В периоде отмечен сбой учёта';
  return null;
}
export function campaignGoalEvidence(stats = {}, camp = {}, metrika = {}, goal, from, to, today, opts={}) {
  return campaignGoalIssue(stats,camp,metrika,goal,from,to,today,opts)===null;
}
export function portfolioSummary({ month, today, plan = {}, stats = {}, campaigns = [], metrika = {}, skip = null, now = Date.now() }) {
  if (!validMonth(month)) throw new Error('Некорректный месяц');
  return summarizePeriod({ month, from: month + '-01', end: monthEnd(month), today, plan, stats, campaigns, metrika, skip, now });
}
export function weeklyPortfolioSummary({ week, today, plan = {}, stats = {}, campaigns = [], metrika = {}, skip = null, now = Date.now() }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week || '') || !Number.isFinite(Date.parse(week+'T00:00:00Z')) || weekStart(week) !== week) throw new Error('Неделя должна начинаться с понедельника');
  return summarizePeriod({ week, from: week, end: addDays(week,6), today, plan: { ...plan, external: null }, stats, campaigns, metrika, skip, now });
}
function summarizePeriod({ month, week, from, end, today, plan, stats, campaigns, metrika, skip, now }) {
  const p = normalizePortfolio(plan), to = today < end ? today : end;
  const future = from > to;
  const autoWeek=!!week&&week===weekStart(today);
  const evidence = spendEvidence(stats, from, to, { now, today });
  // Считаем все расходы API, включая архивные кампании и записи без текущего названия.
  const by = new Map(), known = new Map(campaigns.map(c => [String(c.id), c]));
  for (const r of stats.daily || []) {
    if (r.date < from || r.date > to || !Number.isFinite(r.cost) || r.cost < 0) continue;
    const id = String(r.cid), x = by.get(id) || { cost: 0, clicks: 0 };
    x.cost += r.cost; x.clicks += Number(r.clicks) || 0; by.set(id, x);
  }
  const ids = new Set([...by.keys(), ...Object.keys(p.allocations), ...campaigns.filter(c => c.state !== 'ARCHIVED').map(c => String(c.id))]);
  const rows = [...ids].map(id => {
    const camp = known.get(id), x = by.get(id) || { cost: 0, clicks: 0 }, manualCap=p.allocations[id]??null;
    const directWeeklyLimit=camp?.budget?.kind==='week'&&Number.isFinite(camp.budget.amount)&&camp.budget.amount>0?money(camp.budget.amount*VAT):null;
    const autoEligible=autoWeek&&!!camp&&camp.state==='ON'&&camp.status==='ACCEPTED'&&(!camp.start||camp.start<=today)&&(!camp.end||camp.end>=today);
    const cap=manualCap??(autoEligible?directWeeklyLimit:null);
    const g = camp ? goalsOf(metrika, camp) : { buy: [], lib: null };
    const count = goal => !future && camp && campaignGoalEvidence(stats, camp, metrika, goal, from, to, today, { skip, now })
      ? convTotal(stats.conv || [], from, to, camp.id, [goal]) : null;
    const cost = money(x.cost), buy = count(g.buy[0]), lib = count(g.lib);
    const status = cap != null && cost >= cap && (cost > 0 || !future) ? 'limit' :
      !future && !evidence.ready ? 'unknown' : cap == null ? 'unplanned' : 'within';
    return { id, name: camp?.name || 'Кампания №' + id, state: camp?.state || '', goal: (metrika.goals || []).find(g => String(g.id) === String(camp?.goal))?.name || '', cost, clicks: x.clicks, cap, manualCap, autoEligible, capSource:manualCap!=null?'manual':cap!=null?'direct':null, status,
      buy, lib, directWeeklyLimit, cpaBuy: evidence.ready && buy > 0 ? money(cost / buy) : null, remaining: evidence.ready && cap != null ? money(cap - cost) : null };
  }).sort((a,b) => b.cost-a.cost || a.name.localeCompare(b.name));
  const spent = money(rows.reduce((a,r) => a+r.cost,0));
  const relevant=rows.filter(r=>r.autoEligible||r.manualCap!=null);
  // Уже потраченные деньги остановленных кампаний учитываем, но их черновые лимиты не добавляем.
  const inactiveSpent=money(rows.filter(r=>!r.autoEligible&&r.manualCap==null).reduce((s,r)=>s+r.cost,0));
  const activeLimit=autoWeek&&relevant.length>0&&relevant.every(r=>r.cap!=null)?money(relevant.reduce((s,r)=>s+r.cap,0)):null;
  const activeRows=rows.filter(r=>r.autoEligible);
  const activeApiLimit=activeRows.length&&activeRows.every(r=>r.directWeeklyLimit!=null)?money(activeRows.reduce((s,r)=>s+r.directWeeklyLimit,0)):null;
  const autoTotal=activeLimit!=null?money(activeLimit+inactiveSpent):null;
  const own=p.own??autoTotal;
  const allocated = money(rows.reduce((a,r)=>a+(r.cap??0),0));
  // Уже потраченные деньги нельзя выдать за свободный резерв, даже если лимит кампании не задан.
  const encumbered = money(rows.reduce((a,r)=>a+Math.max(r.cost,r.cap ?? 0),0));
  return { ...(week ? { week } : { month }), from, to, end, future, ...p, own, manualOwn:p.own, autoWeek, activeLimit, activeApiLimit, inactiveSpent, ownSource:p.own!=null?'manual':autoTotal!=null?(relevant.some(r=>r.capSource==='manual')?'mixed':'direct'):null, evidence, rows, spent, allocated, encumbered,
    remaining: evidence.ready && own != null ? money(own-spent) : null,
    reserve: evidence.ready && p.own != null ? money(p.own-encumbered) : null,
    overallocated: p.own != null && allocated > p.own,
    resource: p.own != null && p.external != null ? money(p.own+p.external) : null };
}
