import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignBudget,campaignBudgetText} from '../direct/js/campaign-budget.js';
import {readFileSync} from 'node:fs';
const side=(v)=>({BiddingStrategyType:'AVERAGE_CPA',AverageCpa:v});
const raw=(Search,Network={BiddingStrategyType:'NETWORK_DEFAULT'})=>({UnifiedCampaign:{BiddingStrategy:{Search,Network}}});
test('weekly budget from the actual active conversion strategy, not the obsolete daily budget',()=>{
 assert.deepEqual(campaignBudget(raw({...side({WeeklySpendLimit:3000000000}),HighestPosition:{WeeklySpendLimit:999000000000}})).budget,{kind:'week',amount:3000});
});
test('explicit custom period wins when both fields exist',()=>{
 const b=campaignBudget(raw(side({BudgetType:'CUSTOM_PERIOD_BUDGET',WeeklySpendLimit:3000000000,CustomPeriodBudget:{SpendLimit:12000000000,StartDate:'2026-12-02',EndDate:'2026-12-15'}}))).budget;
 assert.deepEqual(b,{kind:'period',amount:12000,from:'2026-12-02',to:'2026-12-15'});
});
test('different search and network budgets are not conflated or added',()=>{
 assert.equal(campaignBudget(raw(side({WeeklySpendLimit:3000000000}),side({WeeklySpendLimit:5000000000}))).state,'split');
 assert.equal(campaignBudget(raw(side({WeeklySpendLimit:3000000000}),side({WeeklySpendLimit:3000000000}))).budget.amount,3000);
});
test('package budget and unknown budget are not represented as a campaign limit',()=>{
 const p=raw(side({WeeklySpendLimit:3000000000}));p.UnifiedCampaign.PackageBiddingStrategy={StrategyId:123};
 assert.equal(campaignBudget(p).state,'package');assert.equal(campaignBudget({}).budget,null);
 assert.match(campaignBudgetText({budget:{kind:'week',amount:3000},budgetIncreasePercent:20}),/20%/);
});
test('campaign list is saved before the potentially failing spend report',()=>{
 const s=readFileSync(new URL('../direct/js/sync.js',import.meta.url),'utf8');
 assert.ok(s.indexOf("catalogAt:coreAt")<s.indexOf("name: 'days'"));
});
test('campaign selector does not hide moderation when one other campaign is ON',()=>{
 const s=readFileSync(new URL('../direct/js/app.js',import.meta.url),'utf8');
 assert.match(s,/if \(camps.length === 1\) return campaignView/);
 assert.doesNotMatch(s,/if \(on.length === 1\) return campaignView/);
});
