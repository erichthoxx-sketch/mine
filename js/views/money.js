import { esc, acts, forms, openSheet, opt, toast, N, changes, copyRich } from '../ui.js';
import { npdStatusOf, npdBlock } from '../npd.js';
import { rub, fmtMonth, fmtMonthCap, fmtMonthShort, fmtMonthIn, pct, num } from '../format.js';
import { observedDashboardStats, monthSpendEvidence, directSpendConflicts, monthOutages, paceForecast, monthFinance, monthKey, monthsBetween, byMonth, addDays, buildPlan, planOverridesOf, goalRows, daysInMonth, taxRows, monthEnd, npdDeadline, rocketRows, monthCash, addMonths, DISCOUNT_NOTE, taxByPlatform, bookMonthForecast } from '../calc.js';
import { fmtDate } from '../format.js';
import { goalChart } from '../charts.js';
import { budgetCard } from './ads.js';
import { outageNote } from './home.js';
import { bigGoalOf, bigGoalCard } from '../biggoal.js';

const app = () => window.__app;
const fin = (c, k) => monthFinance(k, { sales: c.sales, legacyDays: c.legacyDays, spend: c.spend, discounts: c.discounts, months: c.monthsMap, settings: c.settings, litnet: c.litnetMoney });
const cashOf = (c, k) => monthCash(k, (x) => fin(c, x), { payments: c.litnetPayments, spend: c.spend, months: c.monthsMap, firstMonth: monthKey(c.firstDate) });

export function money(a) {
  const c = a.ctx(), ui = a.ui;
  if (!c.hasData) return { html: '<div class="card"><p>Сначала загрузите выгрузку продаж на вкладке «Данные».</p></div>' };
  const cur = monthKey(c.dataEnd); // последний месяц, по которому есть данные
  const keys = monthsBetween(monthKey(c.firstDate), monthKey(c.today)).reverse();
  // выбранный вручную месяц помним только до конца календарного месяца: с 1-го числа снова открывается текущий
  const sel = ui.month && keys.includes(ui.month) && ui.monthAt === monthKey(c.today) ? ui.month : cur;
  const f = fin(c, sel), dsc = c.discounts[sel], cash = cashOf(c, sel);
  const e = monthSpendEvidence(sel,c.campaigns,c.data.reports,c.monthsMap,c.today);
  const expenseIncomplete = e.estimated !== 0 || e.missingDirectDays > 0;
  const conflicts=directSpendConflicts(c.campaigns,c.data.reports,sel+'-01',monthEnd(sel));
  const s = c.settings;
  const plan = buildPlan({ startMonth: s.goalStart, startAmount: Number(s.goalAmount), growth: Number(s.goalGrowth) / 100, count: Number(s.goalMonths) || 13, overrides: planOverridesOf(s) });
  const observedMonths = new Set((c.observation ? [...c.observation.days] : []).map(monthKey));
  const factBy = Object.fromEntries(byMonth(c.series).filter(g=>observedMonths.has(g.key)).map((g) => [g.key, g.royalty]));
  const rows = goalRows(plan, factBy, monthKey(c.today), {observedOnly:true}).map((r) => ({ ...r, label: fmtMonth(r.month), short: fmtMonthShort(r.month) }));
  const curRow = rows.find((r) => r.partial);
  const dom = Number(c.dataEnd.slice(8, 10));
  const outM = monthOutages(c.sales, c.legacyDays, c.dataEnd, c.outages);
  const forecast = observedDashboardStats(c.sales,c.legacyDays,c.today,c.outages).forecast;

  // три вкладки тонкой линией: Месяц (итоги и все месяцы) · Налог · Цели (план, большая цель, бюджет рекламы на следующий месяц)
  const MT = [['month', 'Месяц'], ['tax', 'Налог'], ['goals', 'Цели']];
  const tab = MT.some(([k]) => k === ui.moneyTab) ? ui.moneyTab : 'month';
  const tabs = `<div class="lg-tabs money-tabs">${MT.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-act="money.tab" data-k="${k}">${t}</button>`).join('')}</div>`;
  const html = tabs + (tab === 'tax' ? taxCard(c, sel, keys) : tab === 'goals' ? `
  <div class="card"><div class="row between"><h2>Цели</h2><button class="primary" data-act="goal.all">Изменить цели</button></div>
    <p class="small muted">${s.planPath && Object.keys(s.planPath).length ? `По пути к большой цели: ${fmtMonth(Object.keys(s.planPath)[0])} — ${rub(Object.values(s.planPath)[0], 0)}, дальше ≈ +${s.goalGrowth}% в месяц (с учётом налога)` : `Старт: ${fmtMonth(s.goalStart)} — ${rub(s.goalAmount, 0)}, дальше +${s.goalGrowth}% в месяц`}; свои цели по месяцам — кнопка «Изменить цели». План и факт — до вычетов (роялти).</p>
    <div class="chart" id="goalChart"></div>
    <div class="legend"><span><i style="background:var(--bar)"></i>учтенные роялти (светлый — текущий месяц)</span><span><i class="ln"></i>план</span><span><i class="ln3"></i>среднее за 3 месяца</span></div>
    ${forecast != null ? `<div class="alert ${forecast >= curRow.plan ? 'ok' : ''}">${fmtMonthCap(cur)}: пока ${rub(curRow.fact, 0)}, сценарий по 7 закрытым дням ≈ ${rub(forecast, 0)} (план ${rub(curRow.plan, 0)}).${outM.days || outM.ahead ? `<div class="small muted" style="margin-top:4px">${outageNote(outM)}</div>` : ''}</div>` : ''}
    <div class="scroll"><table><tr><th>Месяц</th><th>План</th><th>Факт</th><th>±</th><th>Среднее 3 мес.</th><th></th></tr>
    ${rows.map((r) => `<tr><td>${fmtMonthShort(r.month)}</td><td>${rub(r.plan, 0)}${s.planOverrides?.[r.month] != null && s.planOverrides[r.month] !== '' ? '*' : ''}</td><td>${r.fact == null ? '—' : rub(r.fact, 0)}</td><td class="${r.diff == null ? '' : r.diff >= 0 ? 'up' : 'down'}">${r.diff == null ? '' : rub(r.diff, 0)}</td><td>${r.ma3 == null ? '—' : rub(r.ma3, 0)}</td><td><button class="link" data-act="goal.edit" data-m="${r.month}">✎</button></td></tr>`).join('')}</table></div>
    <div class="hint">* план изменён вручную. Среднее за 3 календарных месяца исключает текущий; рассчитывается только при наличии чисел за все три месяца. Полнота исторических отчетов не подтверждена.</div></div>
  ${bigGoalCard(bigGoalOf(c))}
  ${budgetCard(c)}` : `${sel === cur ? bookForecastCard(c, curRow) : ''}
  <div class="card"><div class="row between"><h2 style="margin:0">Итоги месяца</h2><select id="mSel" data-chg="money.month" style="width:auto">${keys.map((k) => opt(k, fmtMonth(k), sel)).join('')}</select></div>
    ${conflicts.length?'<p class="small down">Есть пересекающиеся отчёты Директа и другие записи. В пересечении учтён фактический расход Яндекса; итог требует сверки. Исходные отчёты сохранены.</p>':''}
    <table style="margin-top:8px">
      <tr><td><b>Доход до вычетов</b> <span class="muted small">(роялти)</span></td><td><b>${rub(f.royalty)}</b></td></tr>
      <tr><td>− Комиссия Rocket <span class="muted small">${f.rocketIndex != null ? 'индекс ' + num(f.rocketIndex, 1) + ' · записано вручную' : 'нет цифр'}</span>${f.rocketFee || f.rocketIndex != null ? ` <button class="link" data-act="rocket.edit" data-m="${sel}">изменить</button>` : ''}</td><td>${rub(f.rocketFee)}</td></tr>
      <tr><td>+ Скидка от Литнета <span class="muted small">${dsc && dsc.forecastDiscount != null && dsc.qualified ? `на сегодня · прогноз на месяц ≈ ${rub(dsc.forecastDiscount, 0)}, в чистый не входит` : dsc && dsc.discount > 0 ? `«Литнет платит», придёт с выплатой за ${fmtMonth(dsc.payoutMonth)}` : 'нет'}</span></td><td>${rub(f.litnetDiscount)}</td></tr>
      <tr><td>− Реклама за месяц <span class="muted small">${expenseIncomplete ? "расчет, не полный факт" : "учтенные расходы"}${f.ownSpend ? ` · своя ${rub(f.ownSpend)}` : ''}</span></td><td>${rub(f.adSpend)}</td></tr>
      <tr><td>− Налог <span class="muted small">${s.taxRate}% от ${s.taxBase === 'royalty' ? 'роялти' : 'полной цены книг'} (${rub(f.taxBase)})</span></td><td>${rub(f.tax)}</td></tr>
      <tr class="total"><td>Расчетный чистый доход</td><td class="${f.net >= 0 ? 'up' : 'down'}">${rub(f.net)}</td></tr>
    </table>
    <div class="hint">Реклама: по отчетам ${rub(e.reported)}, вручную ${rub(e.manual)}, оценка по бюджету ${rub(e.estimated)}.${e.missingDirectDays ? ` Не хватает расхода Директа за ${e.missingDirectDays} кампаний-дней; итог неполный.` : ""}</div>
    <h3>Выплата от Литнета за ${fmtMonth(sel)}</h3>
    <table>
      <tr><td>Роялти − Rocket + скидка <span class="muted small">придёт в ${fmtMonthIn(addMonths(sel, 1))}</span></td><td>${f.payoutActual != null ? rub(f.payoutActual) : '≈ ' + rub(f.payoutExpected)}</td></tr>
    </table>
    <h3>Деньги на руках в ${fmtMonthIn(sel)}</h3>
    <table>
      <tr><td>Пришла выплата <span class="muted small">за ${fmtMonth(addMonths(sel, -1))}</span></td><td>${cash.received == null ? '<span class="muted">нет данных</span>' : `${cash.receivedEstimated ? '≈ ' : ''}${rub(cash.received)}`}</td></tr>
      <tr><td>− Оплачено за рекламу в этом месяце</td><td>${rub(cash.paidAds)}</td></tr>
      <tr><td>− Налог <span class="muted small">за ${fmtMonth(addMonths(sel, -1))}, платится до 28-го</span></td><td>${rub(cash.taxPaid)}</td></tr>
      <tr class="total"><td>На руках</td><td class="${cash.cash == null ? '' : cash.cash >= 0 ? 'up' : 'down'}">${cash.cash == null ? '—' : rub(cash.cash)}</td></tr>
    </table>
    <div class="hint">${DISCOUNT_NOTE}</div>
    ${f.rocketFee ? '' : '<div class="hint">Цифры Rocket за прошедший месяц записываются на вкладке «Реклама». Пока их нет, чистый доход немного завышен.</div>'}
  </div>
  <div class="card"><h2>По месяцам</h2><div class="scroll"><table class="tight"><tr><th>Месяц</th><th>Роялти</th><th>Комиссия Литнета</th><th>Rocket</th><th>Скидка</th><th>Реклама</th><th>Налог</th><th>Чистый</th><th>Выплата</th><th>На руках</th></tr>
    ${keys.map((k) => { const x = fin(c, k), d = c.discounts[k], h = cashOf(c, k); return `<tr><td>${fmtMonthShort(k)}</td><td>${rub(x.royalty, 0)}</td><td>${rub(x.litnetFee, 0)}</td><td>${rub(x.rocketFee, 0)}</td>
      <td>${x.litnetDiscount ? rub(x.litnetDiscount, 0) : '—'}${d && d.forecastDiscount != null && d.qualified ? `<span class="sub">прогноз ${rub(d.forecastDiscount, 0)}</span>` : ''}</td>
      <td>${rub(x.adSpend, 0)}${c.forecast && c.forecast.month === k && c.forecast.total ? `<span class="sub">прогноз ${rub(c.forecast.total, 0)}</span>` : ''}</td>
      <td>${rub(x.tax, 0)}</td>
      <td class="${x.net >= 0 ? '' : 'down'}"><b>${rub(x.net, 0)}</b></td>
      <td>${x.payoutActual != null ? rub(x.payoutActual, 0) : `≈ ${rub(x.payoutExpected, 0)}`}</td>
      <td>${h.cash == null ? '—' : `≈ ${rub(h.cash, 0)}`}</td></tr>`; }).join('')}</table></div>
    <div class="hint">Всё считается само. Реклама — учтенные расходы и оценка по бюджету там, где нет отчета; неполные данные могут изменить чистый доход. Скидка — от Литнета по программе «Литнет платит». Выплата — сколько Литнет перечислит за продажи месяца. На руках — пришедшая выплата за прошлый месяц минус оплаты рекламы и налог.</div></div>
`);
  return { html, after: () => { const el = document.getElementById('goalChart'); if (el) goalChart(el, { rows, fmtVal: (v) => rub(v, 0) }); } };
}

acts['money.tab'] = (d) => { app().ui.moneyTab = d.k; };
changes['money.month'] = (v) => { const a = app(); a.ui.month = v; a.ui.monthAt = monthKey(a.ctx().today); a.rerender(); };


acts['month.edit'] = (d) => {
  const c = app().ctx(), m = c.monthsMap[d.m] || {};
  openSheet(`Другие расходы на рекламу — ${fmtMonth(d.m)}`, `<p class="small muted">То, что не оформлено кампанией: платные баннеры, услуги и т. п. Таргет учитывается в кампаниях сам.</p>
    <label for="ex">Сумма за месяц, ₽</label><input id="ex" name="extraAdSpend" inputmode="decimal" value="${m.extraAdSpend ?? ''}">`, async (fd) => {
    const v = N(fd.get('extraAdSpend'));
    await app().store.put('months', { ...m, id: d.m, month: d.m, extraAdSpend: v == null || Number.isNaN(v) ? null : v });
    toast('Сохранено');
  });
};

acts['goal.edit'] = (d) => {
  const s = app().ctx().settings;
  const cur = s.planOverrides?.[d.m] ?? '';
  openSheet(`План: ${fmtMonth(d.m)}`, `<label>План на месяц, ₽</label><input name="v" inputmode="decimal" value="${cur}" placeholder="по формуле роста"><div class="hint">Пусто — вернуть расчёт по росту ${s.goalGrowth}% в месяц.</div>`, async (fd) => {
    const v = N(fd.get('v'));
    const o = { ...(s.planOverrides || {}) };
    if (v == null || Number.isNaN(v)) delete o[d.m]; else o[d.m] = v;
    await app().store.saveSettings({ planOverrides: o });
  });
};

// Все цели разом: формула роста + ручные суммы по месяцам
acts['goal.all'] = (d) => {
  const s = app().ctx().settings;
  const plan = buildPlan({ startMonth: s.goalStart, startAmount: Number(s.goalAmount), growth: Number(s.goalGrowth) / 100, count: Number(s.goalMonths) || 13, overrides: s.planPath || {} });
  const ov = s.planOverrides || {};
  openSheet('Цели по месяцам', `
    <p class="small muted">Впишите свою цель в любой месяц. Пустое поле — цель считается по формуле роста (серое число).</p>
    <div class="f2"><div><label for="gs">Первый месяц</label><input id="gs" type="month" name="goalStart" value="${s.goalStart}"></div>
    <div><label for="ga">Цель первого месяца, ₽</label><input id="ga" name="goalAmount" inputmode="decimal" value="${s.goalAmount}"></div></div>
    <div class="f2"><div><label for="gg">Рост в месяц, %</label><input id="gg" name="goalGrowth" inputmode="decimal" value="${s.goalGrowth}"></div>
    <div><label for="gm">Месяцев в плане</label><input id="gm" name="goalMonths" inputmode="numeric" value="${Number(s.goalMonths) || 13}"></div></div>
    <h3>Мои цели</h3>
    <div class="scroll"><table>${plan.map((p) => `<tr><td><label for="p_${p.month}" style="margin:0">${fmtMonth(p.month)}</label></td><td><input id="p_${p.month}" name="p_${p.month}" inputmode="decimal" value="${ov[p.month] ?? ''}" placeholder="${num(p.auto)}" style="max-width:150px"></td></tr>`).join('')}</table></div>
    <label class="check"><input type="checkbox" name="reset">Сбросить все мои цели к формуле</label>`, async (fd) => {
    const n = (k) => { const v = N(fd.get(k)); return v == null || Number.isNaN(v) ? undefined : v; };
    const o = fd.get('reset') ? {} : { ...ov };
    if (!fd.get('reset')) for (const p of plan) { const v = n('p_' + p.month); if (v === undefined) delete o[p.month]; else o[p.month] = v; }
    const patch = { goalStart: fd.get('goalStart') || s.goalStart, goalAmount: n('goalAmount') ?? s.goalAmount, goalGrowth: n('goalGrowth') ?? s.goalGrowth, goalMonths: Math.min(60, Math.max(1, Math.round(n('goalMonths') ?? 13))), planOverrides: o };
    // поменяли формулу руками — путь большой цели больше не подставляем
    if (patch.goalStart !== s.goalStart || Number(patch.goalAmount) !== Number(s.goalAmount) || Number(patch.goalGrowth) !== Number(s.goalGrowth)) patch.planPath = null;
    await app().store.saveSettings(patch);
    toast('Цели сохранены');
  });
  // открыто с карточки цели — сразу к полю этого месяца
  if (d?.m) setTimeout(() => { const el = document.getElementById('p_' + d.m); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }, 60);
};

// ---------- налог к уплате ----------
function taxCard(c, sel, keys) {
  const s = c.settings;
  const t = taxRows([...keys].reverse(), (k) => fin(c, k), c.monthsMap, c.dataEnd);
  const r = t.rows.find((x) => x.month === sel);
  const going = !r.closed;
  return `<div class="card tax"><div class="row between"><h2 style="margin:0">Налог к уплате</h2>${t.unpaid ? `<span class="badge bad">не оплачено: ${rub(t.unpaid, 0)}</span>` : '<span class="badge good">долгов нет</span>'}</div>
    <div class="small muted" style="margin-top:6px">${fmtMonthCap(sel)}${going ? ' — месяц ещё идёт, сумма вырастет' : ''}</div>
    <div class="tax-sum">${rub(r.tax)}</div>
    <div class="small muted">${s.taxRate}% от ${s.taxBase === 'royalty' ? 'роялти' : 'полной цены, которую заплатили читатели'}: ${rub(r.base)}</div>
    ${!r.paid && r.tax ? `<div class="small" style="margin-top:4px">Оплатить до <b>${fmtDate(npdDeadline(sel))}</b></div>` : ''}
    <div class="row" style="margin-top:10px">${going ? '<span class="small muted">Чек за этот месяц — после его окончания, когда сумма станет окончательной.</span>' : `<button data-act="tax.check" data-m="${sel}">Чек</button>`}${r.paid ? `<span class="badge good">✔︎ оплачен${r.paidAt ? ' ' + fmtDate(r.paidAt) : ''}</span><button class="link" data-act="tax.unpay" data-m="${sel}">отменить</button>` : going ? '' : `<button class="primary" data-act="tax.pay" data-m="${sel}">Оплачен</button>`}</div>
    ${t.unpaidMonths.filter((k) => k !== sel || going).length ? `<div class="unpaid"><div class="small sub-h">Не оплачено:</div>${t.rows.filter((x) => t.unpaidMonths.includes(x.month)).map((x) => `<div class="row between" style="padding:6px 0"><span>${fmtMonthCap(x.month)} — <b>${rub(x.tax, 0)}</b><br><span class="small muted">оплатить до ${fmtDate(npdDeadline(x.month))}</span></span><span class="row"><button data-act="tax.check" data-m="${x.month}">Чек</button><button class="primary" data-act="tax.pay" data-m="${x.month}">Оплачен</button></span></div>`).join('')}</div>` : ''}
    <details style="margin-top:10px"><summary>По всем месяцам</summary><div class="scroll"><table><tr><th>Месяц</th><th>С суммы</th><th>Налог</th><th>Статус</th><th>Чек</th></tr>
    ${[...t.rows].reverse().map((x) => `<tr><td>${fmtMonthShort(x.month)}</td><td>${rub(x.base, 0)}</td><td><b>${rub(x.tax, 0)}</b></td><td>${x.paid ? `<span class="up">✔︎ ${x.paidAt ? fmtDate(x.paidAt) : 'оплачен'}</span>` : !x.closed ? '<span class="muted">идёт</span>' : x.tax ? `<button class="link" data-act="tax.pay" data-m="${x.month}">оплатила</button>` : '—'}</td><td>${x.closed && x.tax ? `<button class="link" data-act="tax.check" data-m="${x.month}">чек</button>` : ''}</td></tr>`).join('')}</table></div></details>
    ${npdBlock(npdStatusOf(c.sales, c.legacyDays, s, c.today))}
    <div class="hint">Ставку, с чего считать налог и другой доход на НПД можно поменять в «Данные» → «Настройки».</div></div>`;
}
acts['tax.pay'] = async (d) => {
  const c = app().ctx(), m = c.monthsMap[d.m] || {};
  await app().store.put('months', { ...m, id: d.m, month: d.m, taxPaid: true, taxPaidAt: c.today });
  toast(`Налог за ${fmtMonth(d.m)} отмечен оплаченным`);
};
acts['tax.unpay'] = async (d) => {
  const c = app().ctx(), m = c.monthsMap[d.m] || {};
  await app().store.put('months', { ...m, id: d.m, month: d.m, taxPaid: false, taxPaidAt: '' });
};

// Подсказка для «Мой налог»: какие поля заполнить
acts['tax.check'] = (d) => {
  const c = app().ctx(), f = fin(c, d.m), s = c.settings;
  const num = (v) => v.toFixed(2).replace('.', ',');
  // один чек на всё; в названии — все площадки месяца (агентский договор — у Литнета, у других условий не знаем)
  const parts = taxByPlatform(c.sales, d.m, f.taxBase, s.taxBase === 'royalty' ? 'royalty' : 'gross');
  const pls = parts.length ? parts.map((x) => x.name) : ['Литнет'], others = pls.filter((x) => x !== 'Литнет');
  const name = `Продажа электронных книг читателям через ${pls.join(', ')}${others.length ? '' : ' (агентский договор)'}, ${fmtMonth(d.m)}`;
  const going = monthEnd(d.m) > c.dataEnd;
  if (going) { toast('Чек пробивают после окончания месяца, когда сумма станет окончательной'); return; }
  const field = (label, value, copy) => `<div class="item"><div class="small muted">${label}</div><div class="row between"><b style="overflow-wrap:anywhere">${esc(value)}</b>${copy ? `<button type="button" class="link" data-act="copy" data-text="${esc(copy)}">копировать</button>` : ''}</div></div>`;
  openSheet(`Чек в «Мой налог» — ${fmtMonth(d.m)}`, `
    ${going ? '<div class="alert">Месяц ещё идёт — сумма вырастет. Чек лучше пробить после конца месяца, когда загрузите полную выгрузку Литнета.</div>' : ''}
    <p class="small">Приложение «Мой налог» → <b>«Новая продажа»</b> (+ внизу), заполните так:</p>
    <div class="list">
      ${field('Наименование', name, name)}
      ${field('Сумма', rub(f.taxBase), num(f.taxBase))}
      ${field('Покупатель', 'Физическое лицо')}
      ${field('Дата продажи', fmtDate(going ? c.dataEnd : monthEnd(d.m)) + (going ? ' (пока)' : ' — последний день месяца'))}
    </div>
    <p class="small">Налог с этого чека: <b>${rub(f.tax)}</b> (${s.taxRate}% от суммы). Оплатить до <b>${fmtDate(npdDeadline(d.m))}</b>. Чек пробить — до 9-го числа следующего месяца.</p>
    <p class="hint">Почему сумма больше, чем пришло на карту: по агентскому договору Литнет продаёт ваши книги читателям от вашего имени, поэтому доход — вся цена, которую заплатили читатели (${rub(f.taxBase)}), а не ${rub(f.royalty)} после комиссии.${others.length ? ` Для других площадок (${others.join(', ')}) сумма посчитана так же — от цены, которую заплатили читатели; если по договору с площадкой ваш доход — только её выплата, уточните в договоре.` : ''} Покупатели — физлица, поэтому ставка 4 %. «Мой налог» может показать сумму налога чуть меньше — это значит, что работает налоговый вычет 10 000 ₽ для самозанятых, всё правильно.</p>
    <p class="hint">Это подсказка по ответу юриста и закону о самозанятых (422-ФЗ), а не официальная консультация.</p>`,
  // кнопка «Оплачен» — отметить налог за этот месяц оплаченным прямо отсюда
  (c.monthsMap[d.m] || {}).taxPaid ? null : async () => { await acts['tax.pay'](d); }, { submitText: 'Оплачен' });
};
acts.copy = async (d) => {
  toast((await copyRich(d.text).catch(() => false)) ? 'Скопировано' : 'Не получилось скопировать — выделите текст вручную');
};

// ---------- Rocket ----------
export function rocketCard(c, keys) {
  const r = rocketRows([...keys].reverse(), (k) => fin(c, k), c.monthsMap, c.today);
  const cur = r.rows.find((x) => !x.closed);
  const shown = [...r.rows].reverse().filter((x) => x.royalty > 0 || x.fee != null);
  return `<div class="card"><div class="row between"><h2 style="margin:0">Литнет Rocket</h2>${r.missing.length ? `<span class="badge">нет цифр: ${r.missing.length} мес.</span>` : ''}</div>
    <p class="small muted" style="margin:6px 0 0">Комиссию Литнет списывает из роялти сам. Здесь вы просто записываете цифры из кабинета Rocket за прошедший месяц — чтобы видеть, сколько продаж принесла реклама Литнета и во сколько она обошлась.</p>
    ${r.missing.length ? `<div class="unpaid"><div class="small sub-h">Нет цифр за:</div>${r.rows.filter((x) => r.missing.includes(x.month)).map((x) => `<div class="row between" style="padding:6px 0"><span>${fmtMonthCap(x.month)}<br><span class="small muted">итог в кабинете — после ${fmtDate(x.chargeBy)}</span></span><button class="primary" data-act="rocket.edit" data-m="${x.month}">Записать</button></div>`).join('')}</div>` : ''}
    ${cur ? `<p class="small muted" style="margin:10px 0 0">${fmtMonthCap(cur.month)} ещё идёт. Когда он закончится, здесь появится кнопка «Записать» — цифры за месяц лучше вносить после ${fmtDate(cur.chargeBy)}, когда Литнет спишет комиссию и они перестанут меняться.</p>` : ''}
    ${shown.some((x) => x.fee != null || x.index != null) ? `<div class="scroll" style="margin-top:10px"><table><tr><th>Месяц</th><th>Индекс</th><th>Комиссия</th><th>Продаж через Rocket</th><th>Доля от роялти</th><th></th></tr>
      ${shown.filter((x) => x.closed || x.fee != null || x.index != null).map((x) => `<tr><td>${fmtMonthShort(x.month)}${x.closed ? '' : ' <span class="small muted">(идёт)</span>'}</td><td>${x.index == null ? '—' : num(x.index, 1)}</td><td>${x.fee == null ? '<span class="muted">—</span>' : rub(x.fee, 0)}</td><td>${x.sales == null ? '—' : x.total ? `${x.sales} из ${x.total} <span class="muted">(${pct(x.salesShare, 0)})</span>` : x.sales}</td><td>${x.share == null ? '—' : pct(x.share, 1)}</td><td><button class="link" data-act="rocket.edit" data-m="${x.month}">✎</button></td></tr>`).join('')}</table></div>
      <div class="hint">Продаж через Rocket = комиссия ÷ индекс; «из …» — все продажи по кабинету Rocket. Доля от роялти — сколько роялти ушло на комиссию.</div>` : ''}
  </div>`;
}
acts['rocket.edit'] = (d) => {
  const c = app().ctx(), m = c.monthsMap[d.m] || {};
  openSheet(`Rocket — ${fmtMonth(d.m)}`, `<p class="small muted">Цифры из кабинета Rocket за ${fmtMonth(d.m)} (в фильтре дат лучше выбрать 1-е – последнее число месяца): «Индекс», «Комиссия Rocket» и «Все продажи (шт)».</p>
    <div class="f2"><div><label for="ri">Индекс Rocket</label><input id="ri" name="rocketIndex" inputmode="decimal" value="${m.rocketIndex ?? ''}" placeholder="например 34,9"></div>
    <div><label for="rf">Комиссия, ₽</label><input id="rf" name="rocketFee" inputmode="decimal" value="${m.rocketFee ?? ''}" placeholder="например 3 730"></div></div>
    <label for="rt">Все продажи, шт <span class="muted">(необязательно)</span></label><input id="rt" name="rocketTotal" inputmode="numeric" value="${m.rocketTotal ?? ''}" placeholder="например 295">
    <div class="hint">Если продаж через Rocket не было — комиссия 0. «Все продажи, шт» — плитка в кабинете Rocket; по ней видно, какая часть продаж пришла через Rocket.</div>
    ${m.rocketFee != null || m.rocketIndex != null ? `<p><button type="button" class="link danger" data-act="rocket.clear" data-m="${d.m}">Очистить цифры за ${fmtMonth(d.m)}</button></p>` : ''}`, async (fd) => {
    const val = (n) => { const v = N(fd.get(n)); return v == null || Number.isNaN(v) ? null : v; };
    const idx = val('rocketIndex');
    if (idx != null && idx > c.settings.rocketCap) toast(`Индекс ${idx} выше обычного потолка ${c.settings.rocketCap} ₽ — проверьте цифру`);
    await app().store.put('months', { ...m, id: d.m, month: d.m, rocketIndex: idx, rocketFee: val('rocketFee'), rocketTotal: val('rocketTotal') });
    toast('Цифры Rocket записаны');
  });
};

acts['rocket.clear'] = async (d) => {
  const m = app().ctx().monthsMap[d.m] || {};
  await app().store.put('months', { ...m, id: d.m, month: d.m, rocketIndex: null, rocketFee: null, rocketTotal: null });
  document.getElementById('sheet').close();
  toast(`Цифры Rocket за ${fmtMonth(d.m)} очищены`);
};

// Прогноз месяца по книгам: кто сколько принесёт к концу месяца и хватает ли до цели
function bookForecastCard(c, curRow) {
  const lastClosed=addDays(c.today,-1);
  if(monthKey(lastClosed)!==monthKey(c.today))return '';
  const end=c.dataEnd<lastClosed?c.dataEnd:lastClosed;
  const F = bookMonthForecast(c.sales, end, { titles: Object.fromEntries((c.books || []).map((b) => [b.id, b.title])), plan: curRow?.plan ?? null });
  if (!F || !F.rows.length || F.rem <= 0) return '';
  const goal = F.plan == null ? '' : F.gap <= 0
    ? `<p class="up" style="margin:10px 0 0">По этому сценарию цель ${rub(F.plan, 0)} с запасом ≈ ${rub(-F.gap, 0)}.</p>`
    : `<p style="margin:10px 0 0">До цели ${rub(F.plan, 0)} не хватает ≈ <b>${rub(F.gap, 0)}</b>: нужно ${rub(F.needPerDay, 0)} в день вместо нынешних ${rub(F.pace, 0)} — на ${Math.round((F.needPerDay / Math.max(1, F.pace) - 1) * 100)} % больше.</p>`;
  return `<div class="card"><div class="row between"><h2 style="margin:0">Сценарий до конца месяца</h2><span class="small muted">осталось ${F.rem} ${F.rem % 10 === 1 && F.rem !== 11 ? 'день' : [2, 3, 4].includes(F.rem % 10) && ![12, 13, 14].includes(F.rem) ? 'дня' : 'дней'}</span></div>
    <p class="small muted" style="margin:6px 0 4px">Сценарий по последним закрытым дням: учтенные роялти до ${fmtDate(F.month+'-'+String(F.dom).padStart(2,'0'))} и темп 14 календарных дней. Сегодняшний неполный день в темп не включен. Дни без записей могут занижать оценку.</p>
    <div class="list">${F.rows.slice(0, 8).map((b) => `<div class="item"><div class="row between" style="gap:12px"><b style="min-width:0">${esc(b.title)}</b><span style="white-space:nowrap">≈ <b>${rub(b.forecast, 0)}</b></span></div>
      <div class="small muted">за закрытые дни ${rub(b.fact, 0)} · в день ${rub(b.pace, 0)}${b.fresh ? ' (продаётся недавно)' : ''} · ${Math.round(b.share * 100)} % месяца</div><div class="progress"><i style="width:${(b.share * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>
    <div class="row between" style="margin-top:10px"><b>Всего к концу месяца</b><b>≈ ${rub(F.total, 0)}</b></div>${goal}</div>`;
}
