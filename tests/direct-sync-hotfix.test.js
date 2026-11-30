import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignGoalEvidence} from '../direct/js/portfolio.js';
const today='2026-11-30', now=Date.parse(today+'T12:00:00Z'), at=new Date(now).toISOString();
test('Неизвестная цель одной кампании не блокирует другие цели и кампании',()=>{
 const stats={mAt:at,convFrom:'2026-11-01',convTo:today,goalIds:['1','2'],convMissing:[{cid:1,goal:'1',date:today}]};
 const ready=(cid,goal)=>campaignGoalEvidence(stats,{id:cid,counters:[7]},{counterId:7},goal,today,today,today,{now});
 assert.equal(ready(1,'1'),false);assert.equal(ready(1,'2'),true);assert.equal(ready(2,'1'),true);
});

test('Общий отчёт о целях не представляет неполный набор как полный',async()=>{
 const {conversionEvidence}=await import('../direct/js/evidence.js');
 assert.equal(conversionEvidence({mAt:at,convMissing:[{cid:1,goal:'1',date:today}]},today,{now}).ready,false);
});
