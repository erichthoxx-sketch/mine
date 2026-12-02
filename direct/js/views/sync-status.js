import { esc } from '../../../js/ui.js';
import { conversionEvidence } from '../evidence.js';
const time=(iso)=>iso&&Number.isFinite(Date.parse(iso))?new Date(iso).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'нет данных';
const recent=(iso,now)=>Number.isFinite(Date.parse(iso||''))&&now-Date.parse(iso)<=36*3600000&&Date.parse(iso)-now<=3600000;
export function syncSummary({main={},stats={},mk={},settings={},today,now=Date.now(),busy=false}){
 const d=settings.direct||{},issues=[];
 if(!recent(main.catalogAt||main.at,now))issues.push('Список кампаний может быть устаревшим');
 if(!recent(stats.at,now)||stats.spendTo!==today)issues.push('Расходы могут быть устаревшими');
 if(d.lastError)issues.push('Последнее обновление не завершилось');
 if(d.metrika?.counterId){
   const ev=conversionEvidence(stats,today,{now});
   if(!ev.ready)issues.push('Покупки и цена цели подтверждены не полностью');
   if(d.metrikaError||mk.errors?.length||!recent(mk.at,now))issues.push('Данные Метрики неполные');
 }
 if(!d.sandbox&&(stats.incomeError||!recent(stats.incomeAt,now)))issues.push('Расходы в «Доходах» могут отставать');
 if(busy)return {text:'Обновляются данные…',issues:[],kind:'muted'};
 if(issues.length)return {text:issues.slice(0,2).join(' · ')+(issues.length>2?' · ещё '+(issues.length-2):''),issues,kind:'warnc'};
 return {text:'Данные актуальны · '+time(stats.at),issues:[],kind:'muted'};
}
function sources(a){
 const c=a.ctx();return {main:a.snap('main')||{},stats:a.snap('stats')||{},mk:a.snap('mk')||{},settings:c.settings,today:c.today,busy:!!a.ui?.busy,sales:c.data.sales||[]};
}
export function syncIndicatorHtml(a){
 const s=syncSummary(sources(a));
 return '<div class="row between small" style="margin:4px 0;gap:8px"><span class="'+s.kind+'">'+esc(s.text)+'</span><button class="link small" data-act="go" data-to="/settings">Диагностика</button></div>';
}
export function syncDiagnosticsHtml(a){
 const {main,stats,mk,settings,today,sales}=sources(a),d=settings.direct||{},ev=conversionEvidence(stats,today);
 const lastSale=sales.reduce((last,row)=>row.date>last?row.date:last,'');
 const lines=[
 ['Кампании и бюджеты',time(main.catalogAt||main.at)],
 ['Расход',time(stats.at)+(stats.spendTo?' · по '+stats.spendTo:'')],
 ['Последняя ошибка Директа',d.lastError?.text||'нет'],
 ['Цели рекламы',time(stats.mAt)+(stats.convTo?' · по '+stats.convTo:'')+(ev.ready?'':' · '+ev.reason)],
 ['Метрика автора',d.metrikaError||mk.errors?.[0]||time(mk.at)],
 ['Передача в «Доходы»',stats.incomeError||(d.sandbox?'Песочница':time(stats.incomeAt))],
 ['Продажи из «Доходов»',lastSale||'нет загруженных продаж'],
 ['Когорты — последняя сохранённая сводка',time(a.snap('cohorts')?.at)],
 ['Когорты — последняя попытка',time(d.cohortsAttemptAt||d.cohortsAt)+(d.cohortsErr?' · '+d.cohortsErr:'')]
 ];
 return '<div class="list">'+lines.map(([name,value])=>'<div class="item"><b>'+esc(name)+'</b><div class="small muted">'+esc(value)+'</div></div>').join('')+'</div><div class="row"><button data-act="d.reload">Обновить данные</button></div>';
}
