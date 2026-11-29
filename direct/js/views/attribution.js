// Сравнение по запросу: не замедляет обычную синхронизацию и не меняет настройки рекламы.
import { esc, acts } from '../../../js/ui.js';
import { rub, num, fmtShort } from '../../../js/format.js';
import { addDays, outageSet } from '../../../js/calc.js';
import { report } from '../api.js';
import { totals, convTotal } from '../dcalc.js';
import { goalsOf } from '../pult.js';
import { conversionEvidence } from '../evidence.js';
import { campaignGoalEvidence } from '../portfolio.js';
import { metrikaOf } from './metrika.js';
import { demo } from '../demo.js';
import { ATTRIBUTION_MODELS, compareAttribution, campaignLanding, sameLandingCampaigns, repeatedTags } from '../attribution.js';

const val = (v) => v == null ? '—' : num(v);
const money = (v) => v == null ? '—' : rub(v, 0);
const names = { LSCCD: 'Последний значимый (кросс-девайс)', AUTO: 'Автоматическая' };
const goalList = (m, camp) => {
  const g = goalsOf(m || {}, camp);
  return [...new Set([g.lib, ...g.buy].filter(Boolean))].map((id) => ({ id, name: (m?.goals || []).find((x) => String(x.id) === id)?.name || id }));
};
const identity = (a, camp, m) => JSON.stringify([a.store.user?.uid || '', a.ctx().settings.direct?.clientLogin || '', a.ctx().settings.direct?.proxy || '', !!a.ctx().settings.direct?.sandbox, !!demo.on, camp.id, m?.counterId || '', goalList(m, camp).map((g) => g.id), a.ctx().today]);
const counters = (camp, m) => !m?.counterId ? 'Счётчик Метрики не выбран.' : !Array.isArray(camp.counters) ? 'Не удалось прочитать список счётчиков кампании.' : !camp.counters.map(String).includes(String(m.counterId)) ? 'Выбранный счётчик не привязан к кампании. Проверьте настройки в Директе.' : '';
const cohortHtml = (a, camp) => {
  const c = a.ctx(), snap = a.snap('cohorts'), book = campaignLanding(camp, a.snap('main')?.ads || []);
  if (!book || c.settings.direct?.cohortsErr || !snap?.to || snap.to < addDays(c.today, -3) || snap.to >= c.today) return '<p class="small muted">Отложенные покупки: нет свежей когортной выгрузки для этой книги.</p>';
  const cohort = snap.campBooks?.[String(camp.id)]?.[book];
  if (!cohort) return '<p class="small muted">Отложенные покупки: пока нет когорты по этой кампании и книге входа.</p>';
  return '<p class="small"><b>После добавления в библиотеку</b></p><div class="list">' + [7, 14, 30].map((days) => {
    const w = cohort.libToBuy?.[days];
    return '<div class="item"><div class="row between"><span>' + days + ' дней</span><b>' + (w && w.rate != null ? val(w.buyers) + ' из ' + val(w.eligible) + ' · ' + (w.rate * 100).toFixed(1).replace('.', ',') + ' %' : w ? 'мало данных (' + val(w.eligible) + ')' : '—') + '</b></div></div>';
  }).join('') + '</div><p class="small muted">Зрелые когорты, покупка любой книги автора; ID купленной книги Метрика не передаёт. Не складывать с атрибуцией Директа.</p>';
};

export function attributionHtml(a, camp) {
  if (demo.on || a.ctx().settings.direct?.sandbox) return '';
  const c = a.ctx(), m = metrikaOf(c), goals = goalList(m, camp), warning = counters(camp, m);
  const key = identity(a, camp, m), cache = a.ui.attributionCheck;
  const current = cache?.key === key ? cache : null;
  const age = current?.at ? Date.now() - Date.parse(current.at) : 0;
  const reportHtml = current?.data ? '<p class="small muted">Полные дни: ' + fmtShort(current.from) + ' – ' + fmtShort(current.to) + ' · расход с НДС ' + money(current.data.cost) + (age > 36 * 3600000 ? ' · устарело, обновите' : '') + '</p>' + (!current.data.rows ? '<p class="small muted">Яндекс не вернул строк по кампании за этот период.</p>' : '<div class="list">' + goals.map((g) => '<div class="item"><b>' + esc(g.name) + '</b>' + ATTRIBUTION_MODELS.map((model) => {
    const r = current.data.models[model][g.id];
    return '<div class="row between small"><span>' + names[model] + '</span><b>' + val(r.count) + (r.cpa != null ? ' · ' + money(r.cpa) : '') + '</b></div>';
  }).join('') + '</div>').join('') + '</div>') : '';
  return '<div class="card"><div class="row between"><h2 style="margin:0">Атрибуция и покупки</h2><button data-act="attribution.check" data-cid="' + esc(camp.id) + '"' + (warning || !goals.length || cache?.busy || !c.settings.directToken ? ' disabled' : '') + '>' + (current?.busy ? 'Проверяю…' : 'Проверить') + '</button></div>' +
    '<p class="small muted">Сравнение LSCCD и AUTO по одним датам и целям. Только чтение, без смены стратегии.</p>' +
    (warning ? '<p class="small warnc">' + esc(warning) + '</p>' : '') +
    (!goals.length ? '<p class="small warnc">В настройках Метрики не выбраны цели библиотеки и покупки.</p>' : '<p class="small muted">Счётчик ' + esc(m.counterId) + ' · ' + goals.map((g) => esc(g.name) + ' №' + esc(g.id)).join(' · ') + '</p>') +
    (current?.error ? '<p class="small warnc">' + esc(current.error) + '</p>' : '') + reportHtml +
    '<p class="small muted">«—» — данных нет; 0 — Яндекс подтвердил ноль. Модели не складываются. Покупки могут относиться к другим книгам автора, а не только к рекламируемой.</p>' + cohortHtml(a, camp) + '</div>';
}

acts['attribution.check'] = async (d) => {
  const a = window.__app, c = a.ctx(), camp = a.snap('main')?.campaigns?.find((x) => String(x.id) === String(d.cid)), m = metrikaOf(c);
  if (!camp || demo.on || c.settings.direct?.sandbox || counters(camp, m) || a.ui.attributionCheck?.busy || !c.settings.directToken) return;
  const goals = goalList(m, camp);
  if (!goals.length) return;
  const key = identity(a, camp, m), token = c.settings.directToken, from = addDays(c.today, -30), to = addDays(c.today, -1);
  a.ui.attributionCheck = { key, busy: true }; a.rerender();
  try {
    const rows = await report(c.settings, { name: 'attribution-check', fields: ['CampaignId', 'Cost', 'Conversions'], from, to,
      filter: [{ Field: 'CampaignId', Operator: 'IN', Values: [String(camp.id)] }], goals: goals.map((g) => g.id), attributionModels: ATTRIBUTION_MODELS, preserveMissingConversions: true });
    const now = a.ctx();
    if (token !== now.settings.directToken || key !== identity(a, camp, metrikaOf(now))) { a.ui.attributionCheck = null; return; }
    a.ui.attributionCheck = { key, from, to, at: new Date().toISOString(), data: compareAttribution(rows, camp.id, goals.map((g) => g.id)) };
  } catch (e) {
    a.ui.attributionCheck = { key, error: 'Яндекс не отдал сравнение: ' + (e.message || String(e)) };
  } finally { a.rerender(); }
};

// Сводка по книге — расходы суммируются, цели остаются раздельными.
export function bookCampaignsHtml(a, bookId, { always = false } = {}) {
  if (demo.on || a.ctx().settings.direct?.sandbox) return '';
  const c = a.ctx(), main = a.snap('main') || {}, stats = a.snap('stats') || {}, m = metrikaOf(c);
  const camps = sameLandingCampaigns(bookId, main.campaigns, main.ads);
  if (camps.length < (always ? 1 : 2)) return '';
  const from = addDays(c.today, -29), to = c.today, ev = conversionEvidence(stats, to);
  const rows = camps.map((camp) => {
    const spend = totals(stats.daily || [], from, to, camp.id), g = goalsOf(m || {}, camp);
    const known = (id) => campaignGoalEvidence(stats, camp, m || {}, id, from, to, to, { skip: outageSet(c.data.days || []) });
    const count = (id) => id && known(id) ? convTotal(stats.conv || [], from, to, camp.id, [id]) : null;
    const lib = count(g.lib), buy = count(g.buy[0]);
    const goal = (m?.goals || []).find((x) => String(x.id) === String(camp.goal))?.name || 'цель не определена';
    return { camp, spend, lib, buy, goal };
  });
  const sum = rows.reduce((a, r) => a + r.spend.cost, 0), dup = repeatedTags(camps, main.ads);
  return '<div class="card"><h2>Кампании одной книги</h2><p class="small muted">Из вашего кабинета · 30 дней, включая неполный сегодняшний. Найдены по точному номеру книги в ссылках объявлений.</p>' +
    '<p><b>Общий расход: ' + money(sum) + '</b> с НДС</p><div class="list">' + rows.map(({ camp, spend, lib, buy, goal }) =>
    '<div class="item"><div class="row between"><b>' + esc(camp.name) + '</b><span>' + money(spend.cost) + '</span></div><div class="small muted">' + esc(goal) + ' · ' + (camp.state === 'ON' ? 'включена' : 'не включена') + (camp.budget?.kind === 'week' ? ' · лимит ' + money(camp.budget.amount) + '/нед. без НДС' : '') + '</div><div class="small">Библиотеки: ' + val(lib) + ' · Покупки LSCCD: ' + val(buy) + (buy > 0 ? ' · цена цели ' + money(spend.cost / buy) : '') + '</div></div>').join('') + '</div>' +
    (dup.length ? '<p class="small warnc">Одинаковая метка Литнета у нескольких кампаний: по ней их не различить. Если это общая авторская метка «Мой Литнет», сохраните её и разделите источники по ID Директа и отдельным utm_campaign.</p>' : '') +
    (camps.filter((x) => x.state === 'ON').length > 1 ? '<p class="small warnc">Несколько кампаний включены: возможны общие аудитории и перераспределение показов. Это не доказательство конкуренции. Прирост роялти одной книги нельзя целиком приписать каждой кампании.</p>' : '') +
    '<p class="small muted">Покупки — цели автора, не подтверждённые покупки именно этой книги. Чужой кабинет Литнета здесь не виден; фактические расходы и роялти сверяются в «Доходах».</p></div>';
}
