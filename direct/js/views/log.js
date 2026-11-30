// Дневник изменений: что и когда меняли в Директе — и что стало через 7 дней (13.11.2026, её «да»: «чтобы видеть, какие правки сработали»)
import { esc } from '../../../js/ui.js';
import { addDays } from '../../../js/calc.js';
import { historicalDiaryWindow, diaryAdvice } from '../diary-display.js';
import { outageSet } from '../../../js/calc.js';
import { logOf, demo } from '../demo.js';
import { changeDiary } from '../dcalc.js';
import { goalsOf } from '../pult.js';
import { metrikaOf } from './metrika.js';

const BADGE = { better: ['цель стала дешевле', 'up'], worse: ['цель стала дороже', 'down'], mixed: ['эффект правки не выделить','muted'], unknown: ['отчёт неполный','muted'], same: ['без заметной разницы', 'muted'], early: ['предварительно', 'muted'], few: ['мало данных', 'muted'], wait: ['', 'muted'], failed: ['не применилось', 'down'] };
const BY = { ai: 'по плану нейросети', auto: 'автоправило', app: 'вы' };
const dm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const r1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toString().replace('.', ','));
const rub = (v) => (v == null ? '—' : Math.round(v) + ' ₽');
const pc = (p, q) => (p != null && q != null && p > 0 ? ` <span class="${q < p ? 'up' : 'down'}">${q < p ? '−' : '+'}${Math.round(Math.abs(q - p) / p * 100)} %</span>` : '');

export function logView(a, cid = null, { recommendationsOnly = false } = {}) {
  const c = a.ctx(), stats = a.snap('stats') || {}, g = goalsOf(metrikaOf(c) || {});
  const skip = outageSet(c.data.days || []);
  const campaigns=a.snap('main')?.campaigns||[], metrika=metrikaOf(c)||{};
  const campOf=x=>campaigns.find(y=>String(y.id)===String(x.cid));
  const windowOf=(x,from,to,metric)=>historicalDiaryWindow({stats,camp:campOf(x),cid:x.cid,from,to,goal:metric,skip});
  const reviewReady=(x,from,to,metric)=>demo.on||windowOf(x,from,to,metric).complete;
  const list=changeDiary(stats.daily||[],stats.conv||[],logOf(a)||[],c.today,{lib:g.lib,buy:g.buy||[],reviewReady})
    .filter(x=>(cid==null||String(x.log.cid)===String(cid))&&(!recommendationsOnly||x.log.recommendationKey));
  const entries=list.map(x=>{
    const d=x.log.appliedDate||x.log.at.slice(0,10);
    if(!x.log.ok||x.state==='wait')return x;
    const before=windowOf(x.log,addDays(d,-7),addDays(d,-1),x.metric);
    const after=windowOf(x.log,addDays(d,1),addDays(d,7),x.metric);
    return {...x,shownBefore:before,shownAfter:after};
  });
  const latest=entries.find(x=>x.log.ok&&campOf(x.log)?.state==='ON');
  const advice=latest?diaryAdvice(latest,campOf(latest.log),g):null;
  const when = (iso) => new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const pair=(a,b,fmt)=>fmt(a)+' → '+fmt(b);
  const money=v=>v==null?'—':v.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';
  const row=x=>{
    const L=x.log,A=x.shownBefore,B=x.shownAfter;
    const has=A&&B&&(A.hasData||B.hasData), both=has&&A.hasData&&B.hasData;
    const confirmed=both&&A.complete&&B.complete;
    const label=x.state==='failed'?'Не применилось':x.state==='wait'?'Итог '+dm(x.ready):!has?'Нет сохранённых данных':!confirmed?'Сохранённые данные':x.near?'Несколько правок':x.state==='better'?'Цена цели снизилась':x.state==='worse'?'Цена цели выросла':'Наблюдаемая динамика';
    const tone=confirmed&&!x.near?(x.state==='better'?'up':x.state==='worse'?'down':'muted'):'muted';
    const metric=L.reviewMetric||(String(x.metric)===String(g.lib)?'Добавление':'Цель');
    const metrics=has?[
      x.metric&&(A.count!=null||B.count!=null)?esc(metric)+': '+pair(A.cpa,B.cpa,money)+(A.cpa!=null&&B.cpa!=null?pc(A.cpa,B.cpa):'')+' · событий '+pair(A.count,B.count,r1):'',
      'Расход: '+pair(A.cost,B.cost,money)+' · клики '+pair(A.clicks,B.clicks,r1),
      A.cpc!=null||B.cpc!=null?'Цена клика: '+pair(A.cpc,B.cpc,money)+' · CTR '+pair(A.ctr==null?null:A.ctr*100,B.ctr==null?null:B.ctr*100,v=>v==null?'—':r1(v)+' %'):''
    ].filter(Boolean).join('<br>'):'';
    return `<div class="item"><b>${esc(L.text)}</b>
      <div class="small muted" style="margin-top:4px">${when(L.at)} · ${BY[L.by]||'вы'}${L.demo?' · пример':''}</div>
      <div class="small ${tone}" style="margin-top:6px">${esc(label)}${x.near?' · ещё '+x.near+' правок в периоде':''}</div>
      ${metrics?`<div class="small" style="margin-top:5px">${metrics}</div><div class="small muted" style="margin-top:4px">${dm(A.from)}–${dm(A.to)} / ${dm(B.from)}–${dm(B.to)}${!confirmed?' · полнота не подтверждена':''}</div>`:''}
      ${L.why?`<details style="margin-top:8px"><summary class="small muted">Причина изменения</summary><p class="small">${esc(L.why)}</p></details>`:''}
      ${L.errors?.length?`<div class="small down">${esc(L.errors.join('; '))}</div>`:''}${L.warnings?.length?`<div class="small warnc">${esc(L.warnings.join('; '))}</div>`:''}</div>`;
  };
  return {
    html: `<div class="card"><h2>${recommendationsOnly ? 'Правки из «Диагноза»' : 'Дневник изменений'}</h2>${advice?`<p class="small" style="margin:8px 0 14px"><b>Что делать сейчас:</b> ${esc(advice)}</p>`:'' }
      ${list.length ? `<div class="list">${list.map(row).join('')}</div>` : '<p class="muted">Пока ничего не меняли. Здесь будет видно, что, когда и почему поменялось, — и помогло ли.</p>'}</div>`,
  };
}
