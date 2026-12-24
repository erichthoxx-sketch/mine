import { esc } from '../ui.js';
import { npdStatusOf, npdAlert } from '../npd.js';
import { ic } from '../icons.js';
import { ownTasks, isMoneyTask, isImportant, byDue, tdText } from '../tdtasks.js';
import { bigGoalOf, bigGoalLine } from '../biggoal.js';
import { rub, pct, fmtDate, fmtShort, fmtMonth, num } from '../format.js';
import { addDays, observedDashboardStats, booksBreakdown, byWeek, byMonth, movingAverage, incomeSeries, buildPlan, planOverridesOf, monthGoalStatus, monthOutages, outageLoss, monthKey, monthsBetween, taxRows, monthFinance } from '../calc.js';
import { dailyChart, EVENT_TYPES } from '../charts.js';
import { acts, openSheet, toast } from '../ui.js';
import { activeAlerts } from './ads.js';

export function chartInputs(c, from, to) {
  const i0 = c.series.findIndex((d) => d.date >= from);
  const i1 = c.series.length - 1 - [...c.series].reverse().findIndex((d) => d.date <= to);
  const slice = c.series.slice(i0, i1 + 1);
  const events = [];
  for (const d of c.data.days) for (const e of d.events || []) if (d.date >= from && d.date <= to) events.push({ date: d.date, ...e });
  const bands = c.campaigns.filter((k) => !k.oneOff && k.start && k.start <= to && (k.end || to) >= from).map((k) => ({ from: k.start, to: k.end || to, label: k.name }));
  const priceLines = [];
  for (const b of c.books) [...(b.priceHistory || [])].sort((x, y) => x.from.localeCompare(y.from)).slice(1).forEach((p) => { if (p.from >= from && p.from <= to) priceLines.push({ date: p.from, label: `${b.title}: ${rub(p.price)}` }); });
  return { days: slice.map((d) => ({ date: d.date, value: d.royalty, known: d.known })), ma: c.ma.slice(i0, i1 + 1), events, bands, priceLines };
}
export function chartLegend(inp) {
  const types = [...new Set(inp.events.map((e) => e.type))];
  return `<div class="legend"><span><i style="background:var(--bar)"></i>доход за день</span><span><i class="ln"></i>среднее за 7 дней</span>`
    + (inp.bands.length ? '<span><i style="background:var(--band);border:1px solid var(--muted)"></i>реклама</span>' : '')
    + (inp.priceLines.length ? '<span><i class="pr"></i>смена цены</span>' : '')
    + types.map((t) => `<span><i class="dot" style="background:${EVENT_TYPES[t]?.color}"></i>${EVENT_TYPES[t]?.label}</span>`).join('') + '</div>';
}

export function home(app) {
  const c = app.ctx(), ui = app.ui;
  if (!c.hasData) {
    return { html: `<div class="card"><h2>Пока нет данных</h2><p>Начните с импорта выгрузки продаж из кабинета Литнета.</p><a class="btn primary" href="#" data-act="go" data-to="/data">Загрузить Statistic.csv</a></div>` };
  }
  const st = observedDashboardStats(c.sales, c.legacyDays, c.today, c.outages);
  const last = c.series[c.series.length - 1];
  const dayLabel = c.dataEnd === c.today ? 'Сегодня · пока' : `Последний день · ${fmtShort(c.dataEnd)}`;
  const from = ui.range ? (addDays(c.dataEnd, -(ui.range - 1)) < c.firstDate ? c.firstDate : addDays(c.dataEnd, -(ui.range - 1))) : c.firstDate;
  const inp = chartInputs(c, from, c.dataEnd);
  // «По книгам» — только текущий месяц
  const bkFrom = monthKey(c.today) + '-01';
  const bb = booksBreakdown(c.sales, bkFrom, c.today).map((b) => ({ ...b, title: c.titleOf(b.bookId, b.title) }));
  const rangeBtn = (v, t) => `<button class="chip${ui.range === v ? ' on' : ''}" data-act="home.range" data-v="${v}">${t}</button>`;
  const rows = ui.table === 'months' ? byMonth(c.series).reverse() : byWeek(c.series).reverse().slice(0, 26);
  const label = (g) => (ui.table === 'months' ? fmtMonth(g.key) : `${fmtShort(g.from)}–${g.to.slice(0, 4) === c.today.slice(0, 4) ? fmtShort(g.to) : fmtDate(g.to)}`); // год — только если не текущий
  const vs = st.vsPrev;
  const html = `
  <div class="grid4">
    <a class="stat tap" href="#" data-act="go" data-to="/day" data-day="${c.dataEnd}" style="color:inherit;text-decoration:none" title="Открыть день: события, заметка, продажи по книгам"><div class="k">${dayLabel} →</div><div class="v">${rub(last.royalty)}</div><div class="s">${last.qty} шт.: продажи ${last.saleQty}, подписки ${last.subQty}</div></a>
    <div class="stat"><div class="k">Среднее за закрытые 7 дней</div><div class="v">${rub(st.avg7)}</div><div class="s">${fmtShort(st.weekFrom)}–${fmtShort(st.closed)} · учтено ${st.avg7Days}/7 дней</div></div>
    <div class="stat"><div class="k">Этот месяц</div><div class="v">${rub(st.mtd)}</div><div class="s ${vs == null ? '' : vs >= 0 ? 'up' : 'down'}">${vs == null ? 'сопоставимость не подтверждена' : (vs >= 0 ? '▲ ' : '▼ ') + pct(Math.abs(vs)) + ' к тем же закрытым дням'}</div></div>
    <div class="stat"><div class="k">Прошлый месяц</div><div class="v">${rub(st.prevTotal)}</div><div class="s">за ${st.comparableDays} закрытых дн.: ${rub(st.prevSame)}</div></div>
  </div>
  <div class="hint">Последняя учтенная запись: ${st.sources.map(src=>`${esc(src.name)} ${fmtDate(src.last)}`).join(" · ") || "старый трекер"}. Это не дата полного отчета. Сегодняшние продажи могут измениться; дни без записей не включаю в среднее.</div>
  ${activeAlerts(c).map((a) => `<div class="card row between"><span>⚠︎ Таргет «${esc(a.name)}» просел — запросите отчёт у таргетологов</span><button class="link" data-act="go" data-to="/ads">открыть</button></div>`).join('')}
  ${outageNow(c)}${npdReminder(c)}${moneyTasks(c)}${taxReminder(c)}
  ${goalCard(c, st, bigGoalLine(bigGoalOf(c)))}
  <div class="card">
    <div class="chips">${rangeBtn(30, '30 дней')}${rangeBtn(90, '90 дней')}${rangeBtn(180, '180 дней')}${rangeBtn(0, 'Всё время')}</div>
    <div class="chart" id="chart"></div>${chartLegend(inp)}
    <div class="hint">Последняя запись ${fmtDate(c.dataEnd)}. Светлые столбцы — дни без записей, а не подтвержденный ноль.</div>
  </div>
  <div class="card"><h2>По книгам · ${fmtMonth(monthKey(c.today))}</h2>
    ${bb.length ? '' : `<p class="muted">За ${fmtMonth(monthKey(c.today))} продаж пока нет — загрузите свежую выгрузку на вкладке «Данные».</p>`}
    ${bb.map((b) => `<a class="item book-link" href="#" data-act="book.open" data-id="${esc(b.bookId)}" style="padding:8px 0"><div class="row between"><span>${esc(b.title)}</span><b>${rub(b.royalty)}</b></div><div class="small muted">${[b.saleQty ? `продажи ${b.saleQty} шт. · ${rub(b.saleRoyalty, 0)}` : '', b.subQty ? `подписки ${b.subQty} шт. · ${rub(b.subRoyalty, 0)}` : ''].filter(Boolean).join(' · ')}</div><div class="bar-share"><i style="width:${(b.share * 100).toFixed(1)}%"></i></div></a>`).join('')}
  </div>
  <div class="card"><div class="row between"><h2>Таблица</h2><div class="chips"><button class="chip${ui.table !== 'months' ? ' on' : ''}" data-act="home.table" data-v="weeks">Недели</button><button class="chip${ui.table === 'months' ? ' on' : ''}" data-act="home.table" data-v="months">Месяцы</button></div></div>
    <div class="scroll"><table><tr><th>Период</th><th>Доход</th><th>Прод./подп.</th><th>В календарный день</th></tr>
    ${rows.map((g) => `<tr><td>${label(g)}</td><td>${rub(g.royalty)}</td><td>${g.saleQty}/${g.subQty}</td><td>${rub(g.avgPerDay, 0)}</td></tr>`).join('')}</table></div>
    <div class="hint">Доход = учтенные роялти. Неполные данные могут занижать средний доход за календарный день. Неделя — с понедельника.</div>
  </div>`;
  return { html, after: () => dailyChart(document.getElementById('chart'), inp) };
}
acts['home.range'] = (d, el, e) => { window.__app.ui.range = Number(d.v); };
acts['home.table'] = (d) => { window.__app.ui.table = d.v; };
// книга с главной — сразу в её аналитику за текущий месяц
acts['book.open'] = (d) => { const a = window.__app; a.ui.booksMonth = null; a.go('/book/' + d.id); };

// как сбои учтены в прогнозе — одной строкой
const dn = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней'}`;
export function outageNote(out) {
  return [out.days ? `Сбои: ${dn(out.days)}, недополучено ≈ ${rub(out.loss, 0)} — уже в факте` : '', out.ahead ? `впереди ещё ${dn(out.ahead)} сбоя — посчитаны по темпу сбоя` : '', 'остальные дни — по обычному темпу'].filter(Boolean).join('; ');
}
function goalCard(c, st, big = '') {
  const s = c.settings;
  const plan = buildPlan({ startMonth: s.goalStart, startAmount: Number(s.goalAmount), growth: Number(s.goalGrowth) / 100, count: Number(s.goalMonths) || 13, overrides: planOverridesOf(s) });
  const p = plan.find((x) => x.month === monthKey(c.today));
  if (!p) return big ? `<div class="card">${big}</div>` : '';
  const g = monthGoalStatus(p.plan, st.mtd ?? 0, c.today, c.today);
  if (st.mtd == null) return `<div class="card"><h2>Цель: ${fmtMonth(p.month)}</h2><p class="muted">План ${rub(p.plan,0)}. Нет учтенных продаж за этот месяц; результат пока неизвестен.</p>${big}</div>`;
  return `<div class="card"><div class="row between"><h2 style="margin:0">Цель: ${fmtMonth(g.month)}</h2><button class="link" data-act="goal.all" data-m="${g.month}">изменить</button></div>
    <div class="row between small" style="margin-top:8px"><span><b>${rub(g.fact, 0)}</b> из ${rub(g.plan, 0)}</span><span class="muted">${g.share == null ? '' : pct(g.share, 0)}</span></div>
    <div class="progress"><i style="width:${Math.min(100, (g.share || 0) * 100).toFixed(1)}%"></i></div>
    <div class="small">${g.reached ? '✔︎ Цель достигнута по учтенным продажам' : `До цели осталось ${rub(g.plan - g.fact, 0)} · нужно ≈ ${rub(g.needPerDay, 0)} в день`}</div><div class="small muted">${st.forecast==null?'Прогноз пока не считаем: недостаточно подтвержденных наблюдений.':`Сценарий ≈ ${rub(st.forecast,0)} при темпе 7 закрытых дней, без прогноза остатка сегодняшнего дня. Не гарантированный доход.`}</div>${big}</div>`;
}

function moneyTasks(c) {
  // по деньгам и рекламе: на ближайшую неделю, а с приоритетом — всегда, даже без даты
  const list = ownTasks(c.settings).filter((x) => isMoneyTask(x) && ((x.d && x.d <= addDays(c.today, 7)) || isImportant(x))).sort(byDue);
  if (!list.length) return '';
  return `<div class="card td-card"><div class="row between" style="margin-bottom:4px"><h2 style="margin:0">Сегодня · деньги и реклама</h2><a class="small" href="workshop/#/plan">Планер →</a></div><div class="plist">${list.map((x) => `<div class="pitem"><a href="#" class="pi-open tap" data-act="td.open" data-id="${x.id}"><span class="pi-body"><span class="pi-t">${esc(tdText(x.t))}</span><span class="pi-s${x.d && x.d < c.today ? ' down' : ''}">${x.d ? `${x.d < c.today ? 'просрочено · ' : ''}${fmtDate(x.d)}` : 'без даты'}</span></span></a><span class="pi-btns"><button class="td-ok" data-act="td.close" data-id="${x.id}" title="Сделано — закроется и в Todoist" aria-label="Сделано">${ic('check')}</button></span></div>`).join('')}</div></div>`;
}
// сбой идёт сейчас (сегодня или в последний день с данными) — тихая карточка: что случилось и сколько недополучено
function outageNow(c) {
  const day = [c.today, c.dataEnd].find((d) => c.outages?.has(d));
  if (!day) return '';
  const ev = (c.data.days.find((x) => x.date === day)?.events || []).find((e) => e.type === 'outage');
  const l = day <= c.dataEnd ? outageLoss(c.sales, c.legacyDays, day, c.outages) : null;
  return `<a class="card outage-card tap" href="#" data-act="day.open" data-date="${day}"><b>Сбой${ev?.text ? ': ' + esc(ev.text) : ''}</b><div class="small">${day === c.today ? 'Сегодня' : fmtShort(day)} — не по вашей вине.${l ? ` Обычно ≈ ${rub(l.expected, 0)} в день, недополучено ≈ ${rub(l.loss, 0)}.` : ''} Среднее и расчёт рекламы этот день не портит.</div></a>`;
}
function npdReminder(c) {
  const a = npdAlert(npdStatusOf(c.sales, c.legacyDays, c.settings, c.today), c.today);
  return a ? `<a class="card npd-alert tap ${a.level}" href="#" data-act="go" data-to="/money"><b>${esc(a.title)}</b><div class="small">${esc(a.sub)}</div></a>` : '';
}
function taxReminder(c) {
  const keys = monthsBetween(monthKey(c.firstDate), monthKey(c.dataEnd));
  const t = taxRows(keys, (k) => monthFinance(k, { sales: c.sales, legacyDays: c.legacyDays, spend: c.spend, discounts: c.discounts, months: c.monthsMap, settings: c.settings, litnet: c.litnetMoney }), c.monthsMap, c.dataEnd);
  if (!t.unpaid) return '';
  return `<div class="card row between taxline"><span class="tl"><span class="tl-k">Налог к уплате</span><b class="tl-v">${rub(t.unpaid, 0)}</b><span class="tl-s">за ${t.unpaidMonths.map((k) => fmtMonth(k)).join(', ')}</span></span>${t.unpaidMonths.length === 1 ? `<button data-act="tax.check" data-m="${t.unpaidMonths[0]}">Чек</button>` : '<button class="link" data-act="go" data-to="/money" data-mtab="tax">подробнее</button>'}</div>`;
}

// Быстрая отметка: «сегодня выложила главу» — событие на сегодня, книга по умолчанию — в процессе
acts['chapter.quick'] = () => {
  const c = window.__app.ctx();
  const books = c.activeBooks;
  const def = books.find((b) => b.status !== 'done') || books[0];
  openSheet('Выкладка главы', `<label for="cb">Книга</label><select id="cb" name="bookId">${books.map((b) => `<option value="${esc(b.id)}"${b.id === def?.id ? ' selected' : ''}>${esc(b.title)}${b.status === 'done' ? ' (завершена)' : ''}</option>`).join('')}</select>
    <label for="ct">Какая глава (необязательно)</label><input id="ct" name="text" placeholder="например, глава 25">
    <label for="cd">Дата</label><input id="cd" type="date" name="date" value="${window.__app.ui.day || c.today}">`, async (fd) => {
    const date = fd.get('date') || c.today;
    const doc = c.data.days.find((x) => x.id === date) || { id: date, date, events: [], note: '' };
    const ev = { type: 'chapter', bookId: fd.get('bookId'), text: (fd.get('text') || '').trim() };
    await window.__app.store.put('days', { ...doc, id: date, date, events: [...(doc.events || []), ev] });
    toast('Выкладка отмечена');
  }, { submitText: 'Отметить' });
};
