// Портфель рекламы: контрольный план, не баланс счёта и не команда Директу.
import { addDays, monthEnd } from '../../js/calc.js';
import { conversionEvidence, missingConversionsDuringSpend } from './evidence.js';
import { goalsOf } from './pult.js';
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
  if (!stats.spendFrom || stats.spendFrom > from || !stats.spendTo || stats.spendTo < to) return { ready: false, reason: 'Отчёт не подтверждает покрытие всех дат.' };
  if (today && stats.spendTo > today) return { ready: false, reason: 'Даты отчёта не согласованы.' };
  return { ready: true, reason: '' };
}
export function campaignGoalEvidence(stats = {}, camp = {}, metrika = {}, goal, from, to, today, { skip = null, now = Date.now() } = {}) {
  return !!goal && !!metrika.counterId && Array.isArray(camp.counters) &&
    camp.counters.map(String).includes(String(metrika.counterId)) &&
    conversionEvidence(stats, today, { now }).ready &&
    stats.goalIds?.map(String).includes(String(goal)) === true &&
    !!stats.convFrom && stats.convFrom <= from && !!stats.convTo && stats.convTo >= to &&
    !missingConversionsDuringSpend(stats.daily || [], from, to, skip, camp.id);
}
export function portfolioSummary({ month, today, plan = {}, stats = {}, campaigns = [], metrika = {}, skip = null, now = Date.now() }) {
  if (!validMonth(month)) throw new Error('Некорректный месяц');
  const p = normalizePortfolio(plan), from = month + '-01', to = today < monthEnd(month) ? today : monthEnd(month);
  const future = from > to;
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
    const camp = known.get(id), x = by.get(id) || { cost: 0, clicks: 0 }, cap = p.allocations[id] ?? null;
    const g = camp ? goalsOf(metrika, camp) : { buy: [], lib: null };
    const count = goal => !future && camp && campaignGoalEvidence(stats, camp, metrika, goal, from, to, today, { skip, now })
      ? convTotal(stats.conv || [], from, to, camp.id, [goal]) : null;
    const cost = money(x.cost), buy = count(g.buy[0]), lib = count(g.lib);
    const status = cap != null && cost >= cap && (cost > 0 || !future) ? 'limit' :
      !future && !evidence.ready ? 'unknown' : cap == null ? 'unplanned' : 'within';
    return { id, name: camp?.name || 'Кампания №' + id, state: camp?.state || '', goal: (metrika.goals || []).find(g => String(g.id) === String(camp?.goal))?.name || '', cost, clicks: x.clicks, cap, status,
      buy, lib, cpaBuy: evidence.ready && buy > 0 ? money(cost / buy) : null, remaining: evidence.ready && cap != null ? money(cap - cost) : null };
  }).sort((a,b) => b.cost-a.cost || a.name.localeCompare(b.name));
  const spent = money(rows.reduce((a,r) => a+r.cost,0));
  const allocated = money(Object.values(p.allocations).reduce((a,n)=>a+n,0));
  // Уже потраченные деньги нельзя выдать за свободный резерв, даже если лимит кампании не задан.
  const encumbered = money(rows.reduce((a,r)=>a+Math.max(r.cost,r.cap ?? 0),0));
  return { month, from, to, future, ...p, evidence, rows, spent, allocated, encumbered,
    remaining: evidence.ready && p.own != null ? money(p.own-spent) : null,
    reserve: evidence.ready && p.own != null ? money(p.own-encumbered) : null,
    overallocated: p.own != null && allocated > p.own,
    resource: p.own != null && p.external != null ? money(p.own+p.external) : null };
}
