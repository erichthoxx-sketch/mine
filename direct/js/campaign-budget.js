// Read budget from the active strategy, not from unrelated/inactive strategy blocks.
const fields={HIGHEST_POSITION:'HighestPosition',WB_MAXIMUM_CLICKS:'WbMaximumClicks',WB_MAXIMUM_CONVERSION_RATE:'WbMaximumConversionRate',AVERAGE_CPC:'AverageCpc',AVERAGE_CPA:'AverageCpa',PAY_FOR_CONVERSION:'PayForConversion',AVERAGE_CRR:'AverageCrr',PAY_FOR_CONVERSION_CRR:'PayForConversionCrr',PAY_FOR_CONVERSION_MULTIPLE_GOALS:'PayForConversionMultipleGoals',MAX_PROFIT:'MaxProfit',PAY_FOR_CONVERSION_MAX_PROFIT:'PayForConversionMaxProfit'};
const money=x=>typeof x==='number'&&Number.isFinite(x)&&x>0?Math.round(x/10000)/100:null;
function sideBudget(side){
  const v=side?.[fields[side?.BiddingStrategyType]];
  if(!v)return null;
  const week=money(v.WeeklySpendLimit),period=money(v.CustomPeriodBudget?.SpendLimit);
  if(v.BudgetType==='CUSTOM_PERIOD_BUDGET'||(!v.BudgetType&&period&&!week)){
    if(!period)return null;
    return {kind:'period',amount:period,from:v.CustomPeriodBudget.StartDate||'',to:v.CustomPeriodBudget.EndDate||''};
  }
  if(v.BudgetType==='WEEKLY_BUDGET'||(!v.BudgetType&&week&&!period))return week?{kind:'week',amount:week}:null;
  return null;
}
export function campaignBudget(raw){
  const c=raw.UnifiedCampaign||raw.TextCampaign||{};
  if(c.PackageBiddingStrategy?.StrategyId)return {state:'package',budget:null};
  const sides=[c.BiddingStrategy?.Search,c.BiddingStrategy?.Network].filter(s=>s&&!['SERVING_OFF','NETWORK_DEFAULT'].includes(s.BiddingStrategyType));
  const found=sides.map(sideBudget);
  if(found.length&&found.every(x=>x&&JSON.stringify(x)===JSON.stringify(found[0]))){
    const increase=Math.max(0,...sides.map(s=>Number(s[fields[s.BiddingStrategyType]]?.BudgetIncreasePercent)||0));
    return {state:'confirmed',budget:found[0],increase};
  }
  if(found.some(Boolean))return {state:'split',budget:null};
  return {state:'unknown',budget:null};
}
export function campaignBudgetText(camp){
  const b=camp.budget;
  if(b&&b.amount>0){
    const suffix=b.kind==='week'?'в неделю':b.kind==='period'?'на период'+(b.from&&b.to?' '+b.from+' — '+b.to:''):b.kind==='day'?'в день':'';
    return b.amount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽ '+suffix+' (без НДС)'+(camp.budgetIncreasePercent>0?' · адаптация до +'+camp.budgetIncreasePercent+'%':'');
  }
  if(camp.budgetState==='package')return 'пакетная стратегия, общий бюджет отдельно';
  if(camp.budgetState==='split')return 'разные или неполные лимиты поиска и РСЯ — проверьте кабинет';
  if(camp.daily>0)return camp.daily.toLocaleString('ru-RU')+' ₽ в день (устаревшее поле API; без НДС)';
  return 'лимит не получен — не подставляем плановую сумму';
}
