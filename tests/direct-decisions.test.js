import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionCenter, reviewChanges, decisionAllowsReview} from '../direct/js/decisions.js';
const today='2026-11-26', now=Date.parse(today+'T12:00:00Z'), at=new Date(now).toISOString();
const lib={id:1,state:'ON',start:'2026-10-01',goal:11,counters:[42],cpa:10,name:'Библиотеки'};
const buy={...lib,id:2,goal:22,name:'Покупки'};
const row=camp=>({camp,goals:{lib:'11',buy:['22']},convReady:true,st:{key:'on'}});
const metrika={counterId:42,goals:[{id:11,name:'Добавление в библиотеку'},{id:22,name:'Покупка'}]};
const stats={at,mAt:at,spendFrom:'2026-10-01',spendTo:today,convFrom:'2026-10-01',convTo:today,goalIds:['11','22'],daily:[],conv:[]};
const plan={own:1000,allocations:{}};
const build=(over={})=>decisionCenter({rows:[row(lib),row(buy)],main:{campaigns:[lib,buy],ads:[{cid:1,href:'https://litnet.com/ru/book/x-b123'},{cid:2,href:'https://litnet.com/ru/book/x-b123'}]},stats,today,metrika,now,plan,...over});
test('parallel strategies retain distinct actual goals',()=>{
 const D=build();assert.equal(D.parallel.length,1);assert.deepEqual(D.parallel[0].campaigns.map(c=>c.kind),['lib','buy']);
 assert.ok(D.items.every(x=>x.title==='Сохранить отдельную цель'));
});
test('priority budget risk; pace excludes partial day and never below actual spend',()=>{
 const daily=[{date:'2026-11-23',cid:1,cost:100,clicks:1,impr:5},{date:'2026-11-24',cid:1,cost:100,clicks:1,impr:5},{date:'2026-11-25',cid:1,cost:100,clicks:1,impr:5},{date:today,cid:1,cost:400,clicks:1,impr:5}];
 const D=build({stats:{...stats,daily},plan:{own:800,allocations:{1:500}}});assert.equal(D.pace.projection,1000);assert.equal(D.items[0].priority,0);assert.match(D.items[0].title,/лимит|бюджет/i);
 const stale=build({stats:{...stats,at:'2026-10-01'}});assert.equal(stale.pace,null);assert.equal(stale.items[0].priority,0);
});
test('campaign cooldown and price evidence use selected target',()=>{
 const cool=build({log:[{cid:2,ok:true,do:'goal',at:'2026-11-24T10:00:00Z'}]});
 assert.equal(cool.items.find(x=>x.cid===2).until,'2026-12-01');
 const daily=[{cid:2,date:'2026-11-25',cost:500,clicks:200,impr:2000}], conv=[{cid:2,date:'2026-11-25',conv:{11:100,22:5}}];
 const D=build({stats:{...stats,daily,conv}});const x=D.items.find(x=>x.cid===2);assert.equal(x.evidence.metric,'покупка');assert.equal(x.evidence.cpa,100);assert.equal(x.priority,1);
});
test('review uses seven complete days, refuses confounded or insufficient comparisons',()=>{
 const log=[{id:'a',cid:1,ok:true,recommendationKey:'x',reviewGoal:'11',appliedDate:'2026-11-16'}];
 const daily=[{cid:1,date:'2026-11-10',cost:100,clicks:100,impr:1000},{cid:1,date:'2026-11-20',cost:80,clicks:100,impr:1000}], conv=daily.map(x=>({cid:1,date:x.date,conv:{11:10}}));
 const args={log,rows:[row(lib)],stats:{...stats,daily,conv},today,metrika,now};
 assert.equal(reviewChanges(args)[0].delta,-20);
 assert.equal(reviewChanges({...args,log:[...log,{cid:1,ok:true,appliedDate:'2026-11-19'}]})[0].status,'mixed');
 assert.equal(reviewChanges({...args,stats:{...args.stats,conv:[]}})[0].status,'few');
});

test('единая проверка блокирует оптимизацию при глобальном риске, неполных целях и в период наблюдения',()=>{
 const r=row(lib), D=build();
 assert.equal(decisionAllowsReview(D,r,[],today),true);
 assert.equal(decisionAllowsReview(D,{...r,convReady:false},[],today),false);
 assert.equal(decisionAllowsReview(D,r,[{cid:1,ok:true,do:'goal',at:'2026-11-24T10:00:00Z'}],today),false);
 assert.equal(decisionAllowsReview({...D,items:[{cid:null,priority:0}]},r,[],today),false);
});


test('read-only selected goal advice survives missing unrelated purchase report',()=>{
 const daily=[{cid:1,date:'2026-11-18',cost:50,clicks:100,impr:1000},{cid:1,date:'2026-11-25',cost:80,clicks:100,impr:1000}],conv=[{cid:1,date:'2026-11-18',conv:{11:10}},{cid:1,date:'2026-11-25',conv:{11:10}}];
 const r={...row(lib),convReady:false};const D=build({rows:[r],stats:{...stats,daily,conv,convTo:'2026-11-25',convMissing:[{cid:1,goal:'22',date:'2026-11-25'}]}});
 const x=D.items.find(x=>x.cid===1);assert.equal(x.title,'Разобрать рост цены цели');assert.equal(x.evidence.delta,60);assert.match(x.reason,/клики/);
 assert.equal(decisionAllowsReview(D,r,[],today),false);
});
test('selected goal incomplete or changed prevents historical week advice',()=>{
 const r=row(lib),D=build({rows:[r],stats:{...stats,convMissing:[{cid:1,goal:'11',date:'2026-11-25'}]}});
 assert.equal(D.items.find(x=>x.cid===1).title,'Дождаться полных данных');
});
