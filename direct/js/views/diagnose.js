// Вкладка «Диагноз» кампании: оценка, экономика добавления, воронка, узкое место, динамика, разрезы и план на неделю (расчёты — ../diagnose.js)
import { esc, acts, openSheet } from '../../../js/ui.js';
import { rub, num, fmtShort } from '../../../js/format.js';
import { outageSet } from '../../../js/calc.js';
import { diagnose, SEG_NAME } from '../diagnose.js';
import { purchaseDiagnosis } from '../purchase-diagnosis.js';
import { placementRows } from '../qualitycalc.js';
import { logOf } from '../demo.js';
import './recommendations.js';
import { pultModel } from './pult.js';
import { decisionsOf } from './decisions.js';
import { goalKind } from '../decisions.js';
import { q } from './common.js';

const app = () => window.__app;
const pc = (v) => (v == null ? '—' : (Math.round(v * 1000) / 10).toString().replace('.', ',') + ' %');
const sign = (d) => (d == null ? '' : `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)} %`);
const VERD = { cut: ['утечка', 'down'], boost: ['работает лучше', 'up'], few: ['мало данных', 'muted'], ok: ['как в среднем', ''] };

// диагноз кампании по её строке Пульта (там уже книга, цели, ценность добавления)
export function diagOf(a, camp, row = null) {
  const r = row || pultModel(a).rows.find((x) => x.camp.id === camp.id);
  if (!r || !r.convReady || goalKind(r)!=='lib') return null;
  const stats = a.snap('stats') || {}, main = a.snap('main') || {}, c = a.ctx();
  return diagnose({
    camp, daily: stats.daily || [], conv: r.convReady ? stats.conv || [] : [], adDaily: r.convReady ? stats.adDaily || [] : [], ads: main.ads || [],
    places: r.convReady && !stats.placementErr ? placementRows(stats.placements || [], main.campaigns || []) : [],
    segments: r.convReady && !stats.segErr ? stats.segments || [] : [],
    goals: r.goals, today: c.today, libValue: r.econ.libValue, perSale: r.perSale, skip: outageSet(c.data.days || []), log: logOf(a) || [],
  });
}

// маленький график цены добавления (скользящие 7 дней), риски — дни изменений
function trendSvg(D) {
  const pts = D.trend.map((x, i) => ({ i, ...x })).filter((x) => x.cpa != null);
  if (pts.length < 5) return '<p class="small muted">График появится, когда наберётся неделя-две добавлений.</p>';
  const W = typeof window !== 'undefined' && window.innerWidth < 600 ? 360 : 640, H = W < 400 ? 170 : 150, L = 46, R = 8, T = 10, B = 22, n = D.trend.length, max = Math.max(...pts.map((p) => p.cpa)) * 1.12, min = 0;
  const X = (i) => L + (i / (n - 1)) * (W - L - R), Y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const line = pts.map((p) => `${X(p.i).toFixed(1)},${Y(p.cpa).toFixed(1)}`).join(' ');
  const lv = D.unit.libValue != null && D.unit.libValue < max ? `<line class="dg-lv" x1="${L}" x2="${W - R}" y1="${Y(D.unit.libValue)}" y2="${Y(D.unit.libValue)}"/><text class="axis" x="${W - R}" y="${Y(D.unit.libValue) - 4}" text-anchor="end">приносит ${rub(D.unit.libValue, 0)}</text>` : '';
  const marks = D.marks.map((m) => { const i = D.trend.findIndex((x) => x.date === m.date); return i < 0 ? '' : `<line class="dg-mk" x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H - B}"><title>${esc(fmtShort(m.date))}: ${esc(m.text)}</title></line>`; }).join('');
  const tk = [0, 0.5, 1].map((f) => min + f * (max - min));
  return `<svg class="dg-chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Цена добавления по дням">
    ${tk.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="axis" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${rub(v, 0)}</text>`).join('')}
    ${lv}${marks}<polyline class="line1" fill="none" points="${line}"/>
    ${pts.map((p) => `<circle class="dg-dot" cx="${X(p.i)}" cy="${Y(p.cpa)}" r="9"><title>${fmtShort(p.date)}: добавление ${rub(p.cpa, 0)} (за 7 дней: ${p.lib} добавл., ${rub(p.cost, 0)})</title></circle>`).join('')}
    <text class="axis" x="${L}" y="${H - 6}">${fmtShort(D.trend[0].date)}</text><text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${fmtShort(D.trend[n - 1].date)}</text></svg>
    <p class="small muted" style="margin:4px 0 0">Цена добавления за последние 7 дней на каждый день${D.marks.length ? ' · вертикальные риски — ваши изменения (наведите)' : ''}${D.unit.libValue != null ? ' · пунктир — сколько приносит добавление: ниже него — в плюсе' : ''}.</p>`;
}

function groupHtml(g, list) {
  if (!list?.length) return '';
  return `<div class="dg-grp"><div class="dg-gh">${SEG_NAME[g]}</div>${list.map((x) => {
    const [vt, tone] = VERD[x.verdict];
    return `<div class="dg-row"><div class="dg-rl"><span class="dg-name">${esc(x.label)}</span><span class="dg-bar"><i style="width:${Math.max(2, Math.round(x.share * 100))}%"></i></span></div>
      <div class="dg-rv small"><span>${pc(x.share)} расхода</span><span>${num(x.lib)} добавл.</span><span>${x.cpa != null ? rub(x.cpa, 0) : '—'}</span><span class="${tone}">${vt}</span></div></div>`;
  }).join('')}</div>`;
}

export function diagHtml(a, camp) {
  const M=pultModel(a), row = M.rows.find((r) => r.camp.id === camp.id);
  const decision=decisionsOf(a,M).items.find(x=>String(x.cid)===String(camp.id));
  const summary=decision?`<p class="small"><b>${esc(decision.title)}</b> · ${esc(decision.reason)}</p>`:'';
  const button = `<div class="row" style="margin-bottom:10px"><button class="primary" data-act="dg.recommend" data-cid="${camp.id}">Предложить изменения</button></div>`;
  if(row&&goalKind(row)==='buy'){
    const D=purchaseDiagnosis({row,stats:M.stats,today:M.c.today,metrika:M.m});
    const t=D.target, fmt=v=>v==null?'—':rub(v,2), count=v=>v==null?'—':num(v);
    const sections=D.groups.map(g=>`<h3>${esc(g.label)}</h3><div class="list">${g.rows.map(x=>`<div class="item"><b>${esc(x.label)}</b><div class="small muted">Расход ${fmt(x.cost)} · ${count(x.clicks)} кликов · покупок ${count(x.count)} · CPA ${fmt(x.cpa)}</div></div>`).join('')}</div>`).join('');
    return `<div class="dg-wrap">${summary}${button}<h3>Покупки</h3><div class="tiles dg-econ"><div><div class="k">Целевые визиты покупки</div><div class="v">${count(t.count)}</div></div><div><div class="k">Цена покупки с НДС</div><div class="v">${fmt(t.cpa)}</div></div><div><div class="k">Роялти с продажи книги</div><div class="v">${fmt(row.perSale)}</div></div></div><p class="small muted">${t.from&&t.to?esc(t.from+' — '+t.to):''}${t.cached?' · сохранённые события, CPA не подтверждена':''}${t.issue?' · '+esc(t.issue):''}. Покупка может относиться к другой книге; это не доказанный ROI.</p>${D.comparison?.delta!=null?`<p class="small">CPA за завершённые недели: ${fmt(D.comparison.before.cpa)} → ${fmt(D.comparison.recent.cpa)}.</p>`:''}${sections}</div>`;
  }
  if (row && !row.convReady) {const v=row.visible;const t=v?.d30||v?.historical; return summary+(t?`<p class="small">${t.cached?'Сохранённые строки · ':''}${esc(t.from)} — ${esc(t.to)} · расход <b>${rub(t.cost,0)}</b> · ${num(t.impr)} показов · ${num(t.clicks)} кликов · CTR ${t.ctr!=null?pc(t.ctr):'—'} · CPC ${t.cpc!=null?rub(t.cpc,2):'—'}</p>`:'')+(v?.comparison?`<p class="small">Цена цели за 7 завершённых дней: ${rub(v.comparison.before.cpa,2)} → ${rub(v.comparison.recent.cpa,2)}. ${v.comparison.recent.count} событий против ${v.comparison.before.count}; кликов ${v.comparison.recent.clicks} против ${v.comparison.before.clicks}.</p>`:'')+`<p class="small muted">Библиотеки: ${v?.lib.count!=null?num(v.lib.count):esc(v?.lib.issue||'нет отчёта')}. Покупки: ${v?.buy.count!=null?num(v.buy.count):esc(v?.buy.issue||'нет отчёта')}.</p>`+button;}
  const D = diagOf(a, camp, row);
  if (!D) return '<p class="muted">Нет данных по кампании.</p>';
  const u = D.unit;
  const head = `<div class="dg-head"><div class="dg-score dg-${D.grade}">${D.score ?? '…'}</div><div><div class="dg-grade">${esc(D.gradeText)} ${q('score')}</div><div class="small muted">${D.financialStatus === 'unknown' ? 'Окупаемость не подтверждена' : 'Экономика добавлений — расчетная, не фактическая прибыль'}</div>
    ${D.why.length ? D.why.map((x) => `<p class="small" style="margin:2px 0 0">${esc(x)}</p>`).join('') : `<p class="small muted" style="margin:2px 0 0">${esc(D.neck.text)}</p>`}</div></div>`;
  const econ = D.enough ? `<h3>Экономика одного добавления</h3>
    <div class="tiles dg-econ"><div><div class="k">Стоит ${q('cpaLib')}</div><div class="v">${rub(u.cpa, 0)}</div><div class="s">${num(u.lib)} добавл. за 30 дней</div></div>
      <div><div class="k">Расчетная ценность ${q('libValue')}</div><div class="v">${u.libValue != null ? '≈ ' + rub(u.libValue, 0) : '—'}</div><div class="s">${u.libValue != null ? 'роялти × доля, кто потом покупает' : 'нужна Метрика автора и продажи'}</div></div>
      <div><div class="k">${u.margin == null ? 'Покупок с рекламы' : (u.margin >= 1 ? 'Запас' : 'Перерасход') + ' ' + q('margin')}</div><div class="v ${u.margin == null ? '' : u.margin >= 1 ? 'up' : 'down'}">${u.margin == null ? num(u.buy) : pc(Math.abs(u.margin - 1))}</div><div class="s">${u.margin == null ? 'за 30 дней' : u.margin >= 1 ? 'расчетная ценность выше цены' : 'расчетная ценность ниже цены'}</div></div></div>
    ${u.maxCpc != null ? `<p class="small" style="margin:8px 0 0">Точка безубыточности ${q('breakeven')}: при нынешней доле добавлений клик может стоить до <b>${rub(u.maxCpc, 1)}</b> (сейчас ${rub(u.cpc, 1)}); при нынешней цене клика из 100 кликов должны добавлять <b>${pc(u.needCr)}</b> (сейчас ${pc(u.cr)}).</p>` : ''}` : '';
  const funnel = `<h3>Воронка: неделя против трёх до неё ${q('funnel')}</h3><div class="dg-funnel">${D.funnel.map((x) => `<div class="dg-fs"><div class="small muted">${x.label}</div><b>${x.fmt(x.now)}</b><div class="small ${x.tone === 'bad' ? 'down' : x.tone === 'good' ? 'up' : 'muted'}">${x.d == null ? 'не с чем сравнить' : `${sign(x.d)} · было ${x.fmt(x.was)}`}</div></div>`).join('')}</div>`;
  const neck = `<div class="dg-neck dg-${D.neck.k}"><div class="small muted">Узкое место ${q('neck')}</div><b>${esc(D.neck.title)}</b><p class="small" style="margin:4px 0 0">${esc(D.neck.text)}</p><p class="small" style="margin:6px 0 0"><b>Что проверить:</b> ${esc(D.neck.fix)}. Решение о правках — в предложениях по кампании.</p></div>`;
  const groups = Object.entries(D.groups).map(([g, list]) => groupHtml(g, list)).join('');
  return `<div class="dg-wrap">${summary}${button}${row&&goalKind(row)==='buy'?'<p class="small muted">Ниже — дополнительный анализ привлечения в библиотеку, не оценка стратегии на покупки.</p>':''}<div class="row between" style="margin-bottom:6px"><span></span><button class="link small" data-act="dg.guide">Как читать диагноз</button></div>${head}${econ}${funnel}${neck}<h3>Цена добавления по дням ${q('trend')}</h3>${trendSvg(D)}
    ${groups ? `<h3>Где деньги работают, а где утекают ${q('segment')} <span class="small muted" style="font-weight:400">· 30 дней</span></h3>${groups}<p class="small muted">«Утечка» и «работает лучше» — только когда разница с остальными заметна наверняка (95 %); где кликов мало — «мало данных».</p>` : ''}
    ${duelHtml(D.duel)}</div>`;
}

// «Тест объявлений»: победитель — только когда разница не случайна; проигравшее можно остановить, если в группе останется другое
function duelHtml(T) {
  if (!T) return '';
  const lib = T.by === 'lib', m = (x) => (lib ? `${pc(x.cr)} добавляют${x.cpa ? ` · ${rub(x.cpa, 0)}` : ''}` : `CTR ${pc(x.ctr)}`);
  const rows = T.list.slice(0, 6).map((x) => `<div class="dg-row"><div class="dg-rl"><span class="dg-name">${esc(x.title)}</span>${T.status === 'win' && x === T.best ? '<span class="small up">победитель</span>' : T.status === 'win' && x === T.loser ? '<span class="small down">проигрывает</span>' : ''}</div>
    <div class="dg-rv small"><span>${num(lib ? x.clicks : x.impr)} ${lib ? 'кликов' : 'показов'}</span><span>${m(x)}</span></div></div>`).join('');
  const verdict = T.status === 'win'
    ? `<p class="small" style="margin:8px 0 0">«${esc(T.best.title)}» показывает лучший результат по ${lib ? 'добавлениям' : 'кликабельности'}.</p>`
    : '<p class="small muted" style="margin:8px 0 0">Тест ещё идёт. Разница пока может быть случайной.</p>';
  return `<h3>Тест объявлений ${q('adtest')} <span class="small muted" style="font-weight:400">· ${lib ? 'по добавлениям' : 'по кликабельности'}, 30 дней</span></h3>${rows}${verdict}`;
}

// шпаргалка: в каком порядке читать диагноз (для быстрого обучения)
const GUIDE = [
  ['Оценка', 'Общая картина за 30 дней. Не реагируйте на один день — смотрите, куда она движется от недели к неделе.'],
  ['Экономика', 'Главный вопрос: добавление стоит меньше, чем приносит? Если да — расчетная экономика добавления положительна, но прибыль кампании еще не подтверждена. Если нет — смотрите точку безубыточности: какой должна быть цена клика или доля добавлений.'],
  ['Воронка и узкое место', 'Где именно просело: реже кликают (объявления), реже добавляют (страница книги), дороже клик (конкуренция). Чините одно узкое место за раз и ждите неделю.'],
  ['График', 'Помогло ли изменение: риски — ваши правки. Первые 5–7 дней после правки стратегия переучивается, цена скачет — это нормально.'],
  ['Разрезы', 'Куда утекают деньги: площадки и объявления можно отключить здесь, ставки по полу, возрасту и устройствам — в кабинете Директа.'],
  ['Тест объявлений', 'Какой крючок работает. Проигравшее — остановить и заменить новым: так объявления постоянно улучшаются.'],
  ['Предложения', 'Нажмите «Предложить изменения», чтобы проверить кампанию и выбрать правки. Результат появится в журнале.'],
];
acts['dg.guide'] = () => { openSheet('Как читать диагноз', `<ol class="dg-guide">${GUIDE.map(([t, x]) => `<li><b>${t}.</b> ${x}</li>`).join('')}</ol><p class="small muted">Знак «?» у любой цифры объясняет, что она значит и что с ней делать.</p>`, null); return false; };

// строка «Диагноз» в карточке Пульта: оценка, вывод и узкое место — подробности во вкладке кампании
export function diagStrip(a, r) {
  let D; try { D = diagOf(a, r.camp, r); } catch (e) { console.error(e); return ''; }
  if (!D || (!D.enough && !D.unit.cost)) return '';
  return `<a href="#" class="dg-strip" data-act="dg.open" data-id="${r.camp.id}"><span class="dg-score dg-sm dg-${D.grade}">${D.score ?? '…'}</span>
    <span style="min-width:0"><b>${esc(D.gradeText)}</b><span class="small muted"> · ${esc(D.neck.title.toLowerCase())}</span></span><span class="small dg-more">Диагноз →</span></a>`;
}
acts['dg.open'] = (d) => { app().ui.cTab = 'diag'; app().go('/c/' + d.id); return false; };
