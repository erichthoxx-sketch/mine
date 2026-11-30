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
  const historical=last&&last<today&&last>=from30?spend(from30,last):null;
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
    return {count:null,issue};
  };
  return {today:spend(today,today),week:spend(max(weekStart(today),from30),today),d7,d30,historical,
    lib:target(goals.lib),buy:target(goals.buy?.[0]),from30};
}
