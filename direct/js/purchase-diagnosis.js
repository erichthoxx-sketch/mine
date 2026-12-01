// Read-only breakdown for the actual purchase goal. No cross-goal scores or automatic cuts.
import { campaignGoalIssue } from './portfolio.js';
import { SEG_LABEL } from './diagnose.js';
export function purchaseDiagnosis({row,stats={},today,metrika={},now=Date.now()}){
  const v=row.visible||{},target=v.buy||{count:row.econ.buy30,cpa:row.econ.cpaBuy},id=String(row.camp.goal),groups=[];
  const from=target.from,to=target.to;
  // Segment reports cover the last 30 calendar days, not arbitrary fallback windows.
  const day30=new Date(Date.parse(today+'T00:00:00Z')-29*864e5).toISOString().slice(0,10);
  if(!from||to!==today||target.cached||target.issue||campaignGoalIssue(stats,row.camp,metrika,id,from,to,today,{now})!==null)return {target,comparison:v.comparison,groups};
  const verified=rows=>rows.length&&rows.every(r=>Object.hasOwn(r.goals||{},id)&&Number.isFinite(r.goals[id])&&r.goals[id]>=0&&Number.isFinite(r.cost)&&Number.isFinite(r.clicks));
  const group=(rows,key,label,labels={})=>{
    if(!verified(rows))return;
    const by=new Map();
    for(const r of rows){const k=String(r[key]),x=by.get(k)||{label:labels[k]||k,cost:0,clicks:0,count:0};x.cost+=r.cost;x.clicks+=r.clicks;x.count+=r.goals[id];by.set(k,x);}
    groups.push({label,rows:[...by.values()].map(x=>({...x,cpa:x.count>0?x.cost/x.count:null})).sort((a,b)=>b.cost-a.cost)});
  };
  if(!stats.detailsPending&&!stats.detailsError){
    const ads=(stats.adDaily||[]).filter(r=>String(r.cid)===String(row.camp.id)&&r.date>=from&&r.date<=to);
    if(ads.every(r=>r.goalMeasured)&&stats.adGoalsAt&&Date.parse(stats.adGoalsAt)>=Date.parse(stats.at)-3600000)group(ads,'aid','Объявления');
    if(!stats.segErr&&from>=day30&&stats.detailsAt&&Date.parse(stats.detailsAt)>=Date.parse(stats.at)-3600000){
      const segments=(stats.segments||[]).filter(r=>String(r.cid)===String(row.camp.id));
      for(const [key,label] of [['net','Поиск и сети'],['dev','Устройства'],['gen','Пол'],['age','Возраст']])group(segments,key,label,SEG_LABEL[key]);
    }
  }
  return {target,comparison:v.comparison,groups};
}
