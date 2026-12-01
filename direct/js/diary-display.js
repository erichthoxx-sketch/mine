// Historical presentation only. Never authorizes a change to advertising settings.
export function historicalDiaryWindow({stats={},camp,cid,from,to,goal,skip=null}) {
  const match=r=>cid!=null&&String(r.cid)===String(cid)&&r.date>=from&&r.date<=to;
  const rows=(stats.daily||[]).filter(match);
  const conversions=(stats.conv||[]).filter(r=>match(r)&&goal&&Object.hasOwn(r.conv||{},String(goal))&&Number.isFinite(r.conv[String(goal)])&&r.conv[String(goal)]>=0);
  const missing=(stats.convMissing||[]).some(r=>match(r)&&String(r.goal)===String(goal));
  const outage=rows.some(r=>r.cost>0&&skip?.has(r.date));
  const spendCovered=!!stats.spendFrom&&stats.spendFrom<=from&&!!stats.spendTo&&stats.spendTo>=to;
  const goalCovered=!!goal&&!!stats.convFrom&&stats.convFrom<=from&&!!stats.convTo&&stats.convTo>=to&&(stats.goalIds||[]).map(String).includes(String(goal))&&!missing&&!outage;
  const complete=!!camp&&!!camp.start&&camp.start<=from&&spendCovered&&(!goal||goalCovered);
  const sum=(a,k)=>a.reduce((n,r)=>n+(Number.isFinite(r[k])?r[k]:0),0);
  const cost=spendCovered||rows.length?sum(rows,'cost'):null;
  const clicks=spendCovered||rows.length?sum(rows,'clicks'):null, impr=sum(rows,'impr');
  const count=goalCovered||conversions.length?conversions.reduce((n,r)=>n+r.conv[String(goal)],0):null;
  // Saved positive observations remain visible; price based on partial data is labelled accordingly.
  const cpa=cost!=null&&count>0&&!missing&&!outage?cost/count:null;
  const issue=!camp||!camp.start?'Дата запуска не подтверждена':camp.start>from?'Часть периода до запуска кампании':!spendCovered?'Нет подтверждения периода расходов':missing?'В отчёте Яндекса отсутствуют значения цели за часть дат':outage?'В периоде отмечен сбой учёта':goal&&!goalCovered?'Нет подтверждения периода конверсий':'';
  return {from,to,cost,clicks,count,cpa,issue,cpc:cost!=null&&clicks>0?cost/clicks:null,ctr:impr>0?clicks/impr:null,complete,hasData:cost!=null||count!=null};
}
export function diaryAdvice(x,camp,goals={}) {
  const A=x.shownBefore,B=x.shownAfter;
  if(!A?.complete||!B?.complete||x.later||camp?.state!=='ON')return null;
  if(A.count<5||B.count<5||!(A.cpa>0)||B.cpa==null)return null;
  const sameGoal=String(camp.goal||'')===String(x.metric||'')&&!!x.metric;
  if(!sameGoal)return null;
  if(B.cpa>=A.cpa*1.2&&B.count<A.count){
    if(String(camp.goal)===String(goals.lib)&&/получила аудиторию.*добавили.*не купили/i.test(x.log.text||''))return 'Если аудитория «добавили, но не купили» всё ещё подключена к библиотечной группе, протестировать её исключение на 7 дней без других изменений. Для покупок использовать отдельную кампанию.';
    if(!x.near&&x.log.reviewGoal)return 'Если последняя правка всё ещё действует, протестировать возврат к прежней настройке на 7 дней, сохранив бюджет и цель.';
  }
  if(!x.near&&x.log.reviewGoal&&B.cpa<=A.cpa*.9&&B.count>=A.count)return 'Сохранить последнюю настройку; не повышать бюджет только из-за этого результата.';
  return null;
}
