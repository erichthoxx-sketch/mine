// Read-only daily decision model. No API writes or AI calls.
import { addDays, weekStart } from '../../js/calc.js';
import { totals, convTotal } from './dcalc.js';
import { spendEvidence, campaignGoalEvidence, campaignGoalIssue, weeklyPortfolioSummary } from './portfolio.js';
import { campaignLanding } from './attribution.js';
import { VAT } from './pult.js';

const days = (a,b) => Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const money = n => Math.round(n*100)/100;
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && Number.isFinite(Date.parse(d));
const logDate = x => x.appliedDate || x.at?.slice(0,10);
export function goalKind(row) {
  const g = String(row.camp.goal ?? '');
  return g && (row.goals.buy || []).map(String).includes(g) ? 'buy' : g && g === String(row.goals.lib || '') ? 'lib' : 'unknown';
}
export function observationUntil(row, log = [], today) {
  const dates = [row.camp.start, row.subStart, ...log.filter(x => x.ok === true && String(x.cid) === String(row.camp.id) &&
    ['goal','resume'].includes(x.do)).map(logDate)].filter(d => validDate(d) && d <= today);
  return dates.length ? addDays(dates.sort().at(-1),7) : null;
}
export function weeklyPace({today, portfolio, stats, campaigns, now=Date.now()}) {
  const from=weekStart(today), end=addDays(from,6), yesterday=addDays(today,-1), elapsed=days(from,today);
  if (!portfolio.evidence.ready || elapsed < 2 || !spendEvidence(stats,from,yesterday,{today,now}).ready) return null;
  const completed=totals(stats.daily || [],from,yesterday).cost;
  const rate=completed/elapsed;
  // Today is partially observed. Never count its spend twice or forecast below actual spend.
  const todaySpend=totals(stats.daily || [],today,today).cost;
  const projection=money(completed+Math.max(rate,todaySpend)+rate*days(today,end));
  return {rate:money(rate), projection, elapsed, over:portfolio.own == null ? null : money(Math.max(0,projection-portfolio.own))};
}
export function reviewChanges({log=[], rows=[], stats={}, today, metrika={}, skip=null, now=Date.now()}) {
  const by=new Map(rows.map(r=>[String(r.camp.id),r]));
  return log.filter(x=>x.ok===true && x.recommendationKey && x.reviewGoal && validDate(logDate(x)) && logDate(x)<=today)
    .slice().sort((a,b)=>logDate(b).localeCompare(logDate(a))).slice(0,12).map(x=>{
      const d=logDate(x), from=addDays(d,-7), end=addDays(d,7), ready=addDays(d,8), row=by.get(String(x.cid));
      const result={id:x.id,cid:x.cid,title:x.text || 'Изменение',ready,metric:x.reviewMetric || 'Цель'};
      if(today<ready) return {...result,status:'wait'};
      if(!row || !validDate(row.camp.start) || row.camp.start>from ||
        String(row.camp.goal ?? '')!==String(x.reviewGoal) ||
        (validDate(row.subStart) && row.subStart>=from && row.subStart<=end) ||
        !spendEvidence(stats,from,end,{now,today}).ready ||
        !campaignGoalEvidence(stats,row.camp,metrika,x.reviewGoal,from,end,today,{skip,now})) return {...result,status:'unknown'};
      if(log.some(y=>y!==x && y.ok===true && (y.cid==null || String(y.cid)===String(x.cid)) &&
        logDate(y)>=from && logDate(y)<=end)) return {...result,status:'mixed'};
      const window=(a,b)=>{const t=totals(stats.daily || [],a,b,row.camp.id), n=convTotal(stats.conv || [],a,b,row.camp.id,[String(x.reviewGoal)],skip);return {cost:t.cost,count:n,cpa:n>0?money(t.cost/n):null};};
      const before=window(from,addDays(d,-1)), after=window(addDays(d,1),end);
      if(before.count<5 || after.count<5 || !(before.cpa>0)) return {...result,status:'few',before,after};
      return {...result,status:'observed',before,after,delta:money((after.cpa/before.cpa-1)*100)};
    });
}
// Read-only advice uses only the campaign's actual goal and completed days.
export function weeklyGoalDiagnosis({row,stats,today,metrika,skip=null,log=[],now=Date.now()}) {
  const kind=goalKind(row), goal=kind==='unknown'?null:String(row.camp.goal);
  const to=addDays(today,-1), from=addDays(today,-7), prev=addDays(today,-14), prevTo=addDays(today,-8);
  if(!goal)return {issue:'Яндекс не подтвердил конкретную цель стратегии. Не меняем цель по догадке.'};
  const spend=spendEvidence(stats,from,to,{today,now});
  const issue=!spend.ready?spend.reason:campaignGoalIssue(stats,row.camp,metrika,goal,from,to,to,{skip,now});
  if(issue)return {issue};
  const calc=(a,b)=>{const t=totals(stats.daily||[],a,b,row.camp.id),count=convTotal(stats.conv||[],a,b,row.camp.id,[goal],skip);return {...t,count,cpa:count>0?money(t.cost/count):null,cr:t.clicks>0?count/t.clicks:null};};
  const recent=calc(from,to), metric=kind==='buy'?'покупка':'библиотека';
  const comparable=validDate(row.camp.start)&&row.camp.start<=prev&&(!validDate(row.subStart)||row.subStart<prev||row.subStart>to)&&!log.some(x=>x.ok&&String(x.cid)===String(row.camp.id)&&['goal','resume'].includes(x.do)&&logDate(x)>=prev&&logDate(x)<=to)&&spendEvidence(stats,prev,prevTo,{today,now}).ready&&campaignGoalEvidence(stats,row.camp,metrika,goal,prev,prevTo,prevTo,{skip,now});
  const before=comparable?calc(prev,prevTo):null;
  const delta=before?.cpa>0&&recent.cpa!=null?money((recent.cpa/before.cpa-1)*100):null;
  return {issue:null,recent,before,delta,from,to,metric,goal};
}
export function decisionCenter({rows=[], main={}, stats={}, today, plan={}, metrika={}, skip=null, log=[], now=Date.now()}={}) {
  const active=rows.filter(r=>r.camp.state==='ON' && !['draft','ended','soon','stopped'].includes(r.st?.key));
  const portfolio=weeklyPortfolioSummary({week:weekStart(today),today,plan,stats,campaigns:main.campaigns || [],metrika,skip,now});
  const pace=weeklyPace({today,portfolio,stats,now});
  const groups=new Map();
  for(const r of active){const id=campaignLanding(r.camp,main.ads || []);if(id) groups.set(id,[...(groups.get(id)||[]),r]);}
  const parallel=[...groups.entries()].filter(([,rs])=>rs.some(r=>goalKind(r)==='buy') && rs.some(r=>goalKind(r)==='lib'))
    .map(([id,rs])=>({id,title:rs.find(r=>r.book?.title)?.book.title || 'Книга '+id,campaigns:rs.map(r=>({cid:r.camp.id,name:r.camp.name,kind:goalKind(r)}))}));
  const pairIds=new Set(parallel.flatMap(g=>g.campaigns.map(c=>String(c.cid))));
  const items=[];
  const push=(r,priority,title,reason,extra={})=>items.push({cid:r?.camp.id ?? null,name:r?.camp.name || '',priority,title,reason,...extra});
  if(!portfolio.evidence.ready) push(null,0,'Обновить отчет о расходах',portfolio.evidence.reason);
  else if(portfolio.remaining<0 || portfolio.reserve<0 || portfolio.overallocated) push(null,0,'Проверить недельный бюджет','Фактический расход или распределение превышает ваш контрольный план.');
  else if(pace?.over>0) push(null,1,'Проверить темп расхода','При сохранении темпа прогноз выше контрольного лимита недели. Это не автоматическое изменение бюджета.',{exposure:pace.over});
  for(const r of active){
    const cid=r.camp.id, kind=goalKind(r), budget=portfolio.rows.find(x=>String(x.id)===String(cid)), until=observationUntil(r,log,today);
    const ownGoal=kind==='unknown'?null:String(r.camp.goal);
    const from=addDays(today,-7), to=addDays(today,-1);
    const diagnosis=weeklyGoalDiagnosis({row:r,stats,today,metrika,skip,log,now});
    const usable=!diagnosis.issue;
    if(portfolio.evidence.ready && budget?.cap!=null && budget.cost>=budget.cap) {push(r,0,'Проверить лимит кампании','Контрольный лимит достигнут; не увеличивать его без отдельного решения.');continue;}
    if(!ownGoal){push(r,0,'Проверить учет цели',diagnosis.issue);continue;}
    if(r.st?.key==='idle'){push(r,1,'Проверить показы','Проверить баланс, статус и настройки в кабинете; стратегию пока не менять.');continue;}
    if(!validDate(r.camp.start) || !until || today<until){push(r,2,'Оставить без изменений',until?'Период наблюдения до '+until+'.':'Дата запуска не подтверждена.',{until});continue;}
    if(!usable){push(r,2,'Дождаться полных данных',diagnosis.issue);continue;}
    const t=diagnosis.recent, count=t.count, cpa=t.cpa;
    const target=r.camp.cpa>0?money(r.camp.cpa*VAT):null, metric=kind==='buy'?'покупка':'библиотека';
    const evidence={count,cpa,target,metric,from,to,before:diagnosis.before,delta:diagnosis.delta};
    if(target!=null && count>=5 && cpa>target*1.5){push(r,1,'Разобрать стоимость цели','Фактическая цена выше заданной более чем на 50% с НДС. Проверить предложения, не менять ставку автоматически.',{evidence,exposure:money(Math.max(0,t.cost-count*target))});continue;}
    if(count===0 && t.clicks>=100 && t.cost>0){push(r,1,'Проверить отсутствие целей','За семь полных дней есть расход и клики, но нет зарегистрированной цели. Проверить атрибуцию и объявления.',{evidence});continue;}
    if(diagnosis.delta>=20&&diagnosis.before?.count>=5&&count>=5){
      const b=diagnosis.before, cpcUp=b.cpc>0&&t.cpc>=b.cpc*1.15, crDown=b.cr>0&&t.cr<=b.cr*.85;
      const reason=(cpcUp&&crDown?'Подорожали клики и снизилась доля целевых событий на клик.':cpcUp?'Подорожали клики. Сравнить площадки и запросы по цене цели.':crDown?'Снизилась доля целевых событий на клик. Сравнить объявления и переходы по группам.':'Цена цели выросла; проверить изменение состава трафика.')+' Не менять бюджет только из-за этого сравнения.';
      push(r,1,'Разобрать рост цены цели',reason,{evidence});continue;
    }
    if(pairIds.has(String(cid))){push(r,2,'Сохранить отдельную цель','У книги уже есть пара кампаний на библиотеку и покупку. Не переводить автоматически одну в другую; сравнивать их по собственным целям.',{evidence});continue;}
    if(r.st?.key==='capped'){push(r,2,'Не увеличивать бюджет автоматически','Лимит стратегии близок к исчерпанию; стоимость целей не доказывает окупаемость.',{evidence});continue;}
    push(r,3,'Оставить без изменений',count<5?'Мало целевых событий для надежного решения.':'Явной причины вмешиваться по выбранной цели нет. Окупаемость конкретной книги не подтверждена.',{evidence});
  }
  items.sort((a,b)=>a.priority-b.priority || (b.exposure||0)-(a.exposure||0) || String(a.cid??'').localeCompare(String(b.cid??'')));
  return {items,portfolio,pace,parallel,reviews:reviewChanges({log,rows,stats,today,metrika,skip,now})};
}

 // All proposal surfaces share this read-only gate. Explicit manual controls remain separate.
export function decisionAllowsReview(D, row, log, today) {
  if(!row || !row.convReady || !validDate(row.camp.start) || row.camp.start>today || goalKind(row)==='unknown' || row.camp.state!=='ON' || ['draft','ended','soon','stopped','idle'].includes(row.st?.key)) return false;
  const until=observationUntil(row,log,today);
  return !!until && until<=today && D.portfolio.evidence.ready &&
    !D.items.some(i=>i.priority===0 && (i.cid==null || String(i.cid)===String(row.camp.id)));
}
