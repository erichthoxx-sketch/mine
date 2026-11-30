// Presentation-only read model. It never authorizes mutations or estimates profit.
import {addDays, weekStart} from '../../js/calc.js';
import {totals,convTotal} from './dcalc.js';
import {spendEvidence,campaignGoalIssue} from './portfolio.js';
const max=(a,b)=>a>b?a:b;
const min=(a,b)=>a<b?a:b;
export function visibleMetrics({stats={},camp={},metrika={},goals={},today,skip=null,now=Date.now()}) {
  const from30=max(addDays(today,-29),camp.start&&camp.start<=today?camp.start:'0000');
  const spend=(from,to)=>{
    const evidence=spendEvidence(stats,from,to,{today,now});
    if(evidence.ready) return {...totals(stats.daily||[],from,to,camp.id),from,to,cached:false};
    return null;
  };
  const last=stats.spendTo&&stats.spendTo<=today?stats.spendTo:null;
  const historicSpendRows=(stats.daily||[]).filter(r=>String(r.cid)===String(camp.id)&&r.date>=from30&&r.date<=today);
  const observedEnd=historicSpendRows.map(r=>r.date).sort().at(-1);
  // Old snapshots lack range metadata. Show the recorded rows, never turn absent dates into confirmed zeros.
  const historical=(last&&last<today&&last>=from30?spend(from30,last):null)||
    (historicSpendRows.length?{...totals(stats.daily||[],from30,observedEnd,camp.id),from:historicSpendRows.map(r=>r.date).sort()[0],to:observedEnd,cached:true}:null);
  const d30=spend(from30,today), d7=spend(max(addDays(today,-6),from30),today);
  const target=(goal)=>{
    const issue=campaignGoalIssue(stats,camp,metrika,goal,from30,today,today,{skip,now});
    const ranges=[[from30,today],[max(addDays(today,-7),from30),addDays(today,-1)]];
    if(stats.convTo&&stats.convTo<today&&stats.convTo>=from30) ranges.push([from30,stats.convTo]);
    for(const [from,to] of ranges) {
      if(from>to)continue;
      // Use the report's own last date for historical periods, without inventing today's data.
      if(campaignGoalIssue(stats,camp,metrika,goal,from,to,to,{skip,now})!==null) continue;
      const count=convTotal(stats.conv||[],from,to,camp.id,[goal],skip), t=spend(from,to);
      return {count,from,to,cpa:t&&count>0?t.cost/count:null,issue:null};
    }
    const rows=(stats.conv||[]).filter(r=>String(r.cid)===String(camp.id)&&r.date>=from30&&r.date<=today&&Object.hasOwn(r.conv||{},String(goal))&&Number.isFinite(r.conv[String(goal)])&&r.conv[String(goal)]>=0&&!(stats.convMissing||[]).some(m=>String(m.cid)===String(camp.id)&&String(m.goal)===String(goal)&&m.date===r.date));
    // A saved positive event is useful even if the latest attempt failed. No missing value is treated as zero.
    if(goal&&rows.length) {
      const dates=rows.map(r=>r.date).sort();
      return {count:rows.reduce((n,r)=>n+r.conv[String(goal)],0),from:dates[0],to:dates.at(-1),cpa:null,issue,cached:true};
    }
    return {count:null,issue};
  };
  const lib=target(goals.lib),buy=target(goals.buy?.[0]);
  // Compare completed, equally long periods only. Both spend and the individual goal must cover each.
  const compare=(goal)=>{
    const end=min(addDays(today,-1),stats.spendTo||'0000'), goalEnd=min(end,stats.convTo||'0000');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(goalEnd)||goalEnd<from30) return null;
    const start=addDays(goalEnd,-6), prev=addDays(start,-7);
    if(prev<from30) return null;
    const range=(from,to)=>{
      const t=spend(from,to);
      if(!t||campaignGoalIssue(stats,camp,metrika,goal,from,to,to,{skip,now})!==null)return null;
      const count=convTotal(stats.conv||[],from,to,camp.id,[goal],skip);
      return {...t,count,cpa:count>0?t.cost/count:null,cr:t.clicks>0?count/t.clicks:null};
    };
    const recent=range(start,goalEnd),before=range(prev,addDays(start,-1));
    if(!recent||!before)return null;
    const delta=recent.cpa!=null&&before.cpa>0?recent.cpa/before.cpa-1:null;
    return {recent,before,delta,goal};
  };
  return {today:spend(today,today),week:spend(max(weekStart(today),from30),today),d7,d30,historical,
    lib,buy,comparison:compare(goals.own&&goals.buy?.map(String).includes(String(goals.own))?goals.buy[0]:goals.lib),from30};
}
