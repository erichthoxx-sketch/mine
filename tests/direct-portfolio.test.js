import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portfolioSummary, weeklyPortfolioSummary, campaignGoalEvidence, normalizePortfolio } from '../direct/js/portfolio.js';
import { retargetItems } from '../direct/js/autorules.js';
const today='2026-12-10', now=Date.parse(today+'T12:00:00Z');
const metrika={counterId:1,goals:[{id:2,name:'Покупка книги'},{id:3,name:'В библиотеку'}],main:[2]};
const campaigns=[{id:1,state:'ON',name:'Покупки',goal:2,counters:[1]},{id:2,state:'ARCHIVED',name:'Старая',counters:[1]}];
const stats={at:today+'T10:00:00Z',mAt:today+'T10:00:00Z',spendFrom:'2026-11-01',spendTo:today,convFrom:'2026-11-01',convTo:today,goalIds:['2','3'],daily:[{date:'2026-12-01',cid:1,cost:300,clicks:20},{date:'2026-12-03',cid:2,cost:200,clicks:10},{date:'2026-12-02',cid:99,cost:100,clicks:3},{date:'2026-11-30',cid:1,cost:500}],conv:[{date:'2026-12-01',cid:1,conv:{2:3}}]};
const args={month:'2026-12',today,now,stats,campaigns,metrika,plan:{own:1000,external:2500,allocations:{1:500}}};
test('Лимит учитывает архивные и неизвестные кампании, резерв не равен остатку',()=>{
 const x=portfolioSummary(args);
 assert.equal(x.spent,600);assert.equal(x.remaining,400);assert.equal(x.reserve,200);assert.equal(x.resource,3500);
 assert.equal(x.rows.find(r=>r.id==='1').cpaBuy,100);
});
test('Неполный отчет не дает остаток, будущий месяц не наследует расход',()=>{
 const x=portfolioSummary({...args,stats:{...stats,spendFrom:today}});
 assert.equal(x.remaining,null);assert.equal(x.reserve,null);assert.equal(x.spent,600);
 const y=portfolioSummary({...args,month:'2027-01'});
 assert.equal(y.spent,0);assert.equal(y.remaining,1000);assert.equal(y.reserve,500);
});
test('Нет нужной цели, счетчика, полного периода или был сбой — не ноль покупок',()=>{
 const c=campaigns[0], from='2026-12-01';
 assert.equal(campaignGoalEvidence(stats,c,metrika,2,from,today,today,{now}),true);
 assert.equal(campaignGoalEvidence({...stats,goalIds:['3']},c,metrika,2,from,today,today,{now}),false);
 assert.equal(campaignGoalEvidence(stats,{...c,counters:[]},metrika,2,from,today,today,{now}),false);
 assert.equal(campaignGoalEvidence(stats,c,metrika,2,from,today,today,{now,skip:new Set([from])}),false);
});
test('Перерасход и лишнее распределение не прячутся, нулевой лимит допустим',()=>{
 const x=portfolioSummary({...args,plan:{own:400,allocations:{1:0,2:500}}});
 assert.equal(x.remaining,-200);assert.equal(x.overallocated,true);
 assert.equal(x.rows.find(r=>r.id==='1').status,'limit');
 assert.deepEqual(normalizePortfolio({own:'',external:-1,allocations:{'1':'0','x':500}}),{own:null,external:null,allocations:{1:0}});
});
test('Общая цель автора не создает новые аудитории без проверенного сегмента',()=>{
 const main={campaigns:[{id:1,state:'ON',goal:2,strategy:{network:'ON'}}],groups:[{id:9,cid:1}]};
 assert.deepEqual(retargetItems({main,goals:{lib:'3',buy:['2']},allowNew:false,buys:{1:20}}),[]);
});

test('Неделя с понедельника по воскресенье, включая границу месяца; следующий период без старого расхода',()=>{
 const x=weeklyPortfolioSummary({...args,week:'2026-11-30',plan:{own:2000,allocations:{1:1000}},campaigns:[{...campaigns[0],budget:{kind:'week',amount:1000}},campaigns[1]]});
 assert.equal(x.end,'2026-12-06');assert.equal(x.spent,1100);assert.equal(x.remaining,900);assert.equal(x.rows.find(r=>r.id==='1').directWeeklyLimit,1220);assert.equal(x.reserve,700);
 const next=weeklyPortfolioSummary({...args,week:'2026-12-14',plan:{own:2000}});assert.equal(next.spent,0);assert.equal(next.remaining,2000);assert.equal(next.reserve,2000);
 assert.throws(()=>weeklyPortfolioSummary({...args,week:'2026-12-01'}),/понедельника/);
});
test('Недельный остаток не выдается при неполном отчете',()=>{
 const x=weeklyPortfolioSummary({...args,week:'2026-12-07',stats:{...stats,spendFrom:today},plan:{own:1000}});assert.equal(x.remaining,null);assert.equal(x.reserve,null);
});

test('current week uses API budgets without storing duplicate plans',()=>{
 const camps=[{id:1,state:'ON',status:'ACCEPTED',name:'A',budget:{kind:'week',amount:2500}},{id:2,state:'ON',status:'ACCEPTED',name:'B',budget:{kind:'week',amount:5000}}];
 const x=weeklyPortfolioSummary({...args,week:'2026-12-07',campaigns:camps,plan:{},stats:{...stats,daily:[]}});
 assert.equal(x.own,9150);assert.equal(x.manualOwn,null);assert.equal(x.rows.find(r=>r.id==='1').cap,3050);assert.equal(x.ownSource,'direct');assert.equal(x.remaining,9150);
 const y=weeklyPortfolioSummary({...args,week:'2026-12-14',campaigns:camps,plan:{}});
 assert.equal(y.own,null);assert.equal(y.rows[0].cap,null);
 const z=weeklyPortfolioSummary({...args,week:'2026-12-07',campaigns:[...camps,{id:3,state:'ON',status:'ACCEPTED'}],plan:{},stats:{...stats,daily:[]}});
 assert.equal(z.own,null);
 const m=weeklyPortfolioSummary({...args,week:'2026-12-07',campaigns:camps,plan:{own:8000,allocations:{1:2000}},stats:{...stats,daily:[]}});
 assert.equal(m.own,8000);assert.equal(m.rows.find(r=>r.id==='1').cap,2000);assert.equal(m.rows.find(r=>r.id==='2').cap,6100);
});
