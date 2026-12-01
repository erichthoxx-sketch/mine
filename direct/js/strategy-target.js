// Explicit single target only. GoalId 13 is Yandex's key-goals sentinel, not a conversion ID.
const positive=x=>Number.isSafeInteger(Number(x))&&Number(x)>0;
const fields={PAY_FOR_CONVERSION:'PayForConversion',AVERAGE_CPA:'AverageCpa',WB_MAXIMUM_CONVERSION_RATE:'WbMaximumConversionRate',AVERAGE_CRR:'AverageCrr',PAY_FOR_CONVERSION_CRR:'PayForConversionCrr'};
export function strategyTarget(st={},priority=[]){
  const found=[],values=[];
  for(const s of [st.Search,st.Network]){
    if(!s||['SERVING_OFF','NETWORK_DEFAULT'].includes(s.BiddingStrategyType))continue;
    const field=fields[s.BiddingStrategyType],v=field&&s[field];
    if(!field||!v||!positive(v.GoalId))return {goal:null,cpa:null};
    let id=Number(v.GoalId);
    if(id===13){const ids=[...new Set(priority.map(x=>Number(x.GoalId)).filter(x=>positive(x)&&x!==13))];if(ids.length!==1)return {goal:null,cpa:null};id=ids[0];}
    found.push(id);
    const n=Number(v.Cpa||v.AverageCpa);
    values.push(Number.isFinite(n)&&n>0?n/1e6:null);
  }
  return found.length&&new Set(found).size===1?{goal:found[0],cpa:values.every(x=>x===values[0])?values[0]:null}:{goal:null,cpa:null};
}
