import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleMetrics} from '../direct/js/visible-metrics.js';
const today='2026-11-30',now=Date.parse(today+'T12:00:00Z'),at=new Date(now).toISOString();
const camp={id:1,start:'2026-11-10',counters:[42]},metrika={counterId:42},goals={lib:'11',buy:['22'],own:'11'};
const daily=[{date:'2026-11-15',cid:1,cost:120,clicks:20,impr:1000},{date:'2026-11-24',cid:1,cost:200,clicks:50,impr:2000}];
const conv=[{date:'2026-11-15',cid:1,conv:{11:10}},{date:'2026-11-24',cid:1,conv:{11:10,22:1}}];
const run=stats=>visibleMetrics({stats,camp,metrika,goals,today,now});
test('legacy saved rows remain visible but not treated as complete report',()=>{
 const v=run({at,mAt:at,daily,conv,mErr:'network'});
 assert.equal(v.today,null);assert.equal(v.historical.cost,320);assert.equal(v.historical.cached,true);
 assert.equal(v.lib.count,20);assert.equal(v.lib.cached,true);assert.equal(v.lib.cpa,null);assert.equal(v.comparison,null);
});
test('previous complete periods compare by independent goal and do not require todays report',()=>{
 const stats={at,mAt:at,daily:[...daily,{date:'2026-11-19',cid:1,cost:100,clicks:30,impr:1000}],conv:[...conv,{date:'2026-11-19',cid:1,conv:{11:10}}],spendFrom:'2026-11-01',spendTo:'2026-11-29',convFrom:'2026-11-01',convTo:'2026-11-29',goalIds:['11','22']};
 const v=run(stats);assert.equal(v.today,null);assert.equal(v.comparison.recent.cpa,20);assert.equal(v.comparison.before.cpa,10);assert.equal(v.comparison.delta,1);
});
