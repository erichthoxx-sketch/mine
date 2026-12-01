import test from 'node:test';
import assert from 'node:assert/strict';
import {goalsOf,campaignEcon,campaignStage,campaignLevers} from '../direct/js/pult.js';
import {strategyTarget} from '../direct/js/strategy-target.js';
import {purchaseDiagnosis} from '../direct/js/purchase-diagnosis.js';
const m={counterId:42,goals:[{id:11,name:'Добавление в библиотеку'},{id:22,name:'Покупка книги'},{id:23,name:'Начало покупки книги'},{id:24,name:'Оплата заказа'}],main:[24]};
const camp={id:1,state:'ON',start:'2026-12-01',goal:22,cpa:54,counters:[42]};
const goals=goalsOf(m,camp),today='2026-12-01',daily=[{cid:1,date:today,clicks:20,impr:1000,cost:65.88}],conv=[{cid:1,date:today,conv:{11:10,22:1}}];
test('actual strategy takes precedence over another purchase goal in settings',()=>assert.deepEqual(goals.buy,['22']));
test('single explicit strategy, key goal sentinel and ambiguous strategy',()=>{
 const side={BiddingStrategyType:'PAY_FOR_CONVERSION',PayForConversion:{GoalId:22,Cpa:54000000}};
 assert.deepEqual(strategyTarget({Search:side,Network:{BiddingStrategyType:'NETWORK_DEFAULT'}}),{goal:22,cpa:54});
 assert.equal(strategyTarget({Search:side,Network:{...side,PayForConversion:{GoalId:11,Cpa:8000000}}}).goal,null);
 const key={...side,PayForConversion:{GoalId:13,Cpa:54000000}};
 assert.equal(strategyTarget({Search:key},[{GoalId:22}]).goal,22);
 assert.equal(strategyTarget({Search:key},[{GoalId:22},{GoalId:11}]).goal,null);
});
test('purchase launch with missing library goal is still visible; no library advice',()=>{
 const econ=campaignEcon(camp,{daily,conv,today,goals,convVerified:false,buyVerified:true,libVerified:false,perSale:82.99});
 assert.equal(econ.buy30,1);assert.equal(econ.lib30,null);assert.equal(econ.usable,true);assert.match(econ.verdict.text,/Обучение/);
 const stage=campaignStage(camp,{econ,st:{key:'on'},goals,conv,today,perSale:82.99,convVerified:true,subStart:'2026-11-17'});
 assert.equal(stage.onBuy,true);assert.match(stage.next.what,/Наблюдать/);assert.equal(stage.price,null);
 assert.deepEqual(campaignLevers(camp,{key:'on'},econ,null,{today,goals}),{levers:[],forecast:null});
});
test('many libraries cannot substitute for a purchase campaign with zero buys',()=>{
 const e=campaignEcon({...camp,start:'2026-11-01'},{daily,conv:[{cid:1,date:today,conv:{11:100}}],today,goals,perSale:82.99});
 assert.equal(e.buy30,0);assert.equal(e.verdict.kind,'wait');assert.match(e.verdict.text,/Покупок за период: 0/);
});
test('purchase breakdown counts actual purchase goal and refuses partial rows',()=>{
 const at='2026-12-01T10:00:00Z',target={count:1,cpa:65.88,from:today,to:today};
 const stats={at,mAt:at,convFrom:today,convTo:today,goalIds:['11','22'],adGoalsAt:at,adDaily:[{cid:1,date:today,aid:9,clicks:20,cost:65.88,goalMeasured:true,goals:{11:10,22:1}}]};
 const run=st=>purchaseDiagnosis({row:{camp,visible:{buy:target}},stats:st,today,metrika:m,now:Date.parse(at)});
 assert.equal(run(stats).groups[0].rows[0].count,1);assert.equal(run(stats).groups[0].rows[0].cpa,65.88);
 assert.equal(run({...stats,adDaily:[{...stats.adDaily[0],goals:{11:10}}]}).groups.length,0);
});
