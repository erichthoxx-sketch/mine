import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyEntry,historyOf,historyReview,legacyHistory} from '../writer/js/piracy-history.js';
import {claimAllowed,autoClaimAllowed,mergeObservation} from '../writer/js/piracy-evidence.js';
import {nextStep,piracySummary} from '../writer/js/piracy.js';
import {queueFacts,queueGroups} from '../writer/js/piracy-queue.js';
const today='2026-12-27';
const event=(type='sent', channel='site', note='Отправлено вручную',day='2026-12-25')=>historyEntry({type,channel,note,day},today);
const base={id:'a',bookId:'1',url:'https://example.com/book',status:'new',foundAt:'2026-12-24T00:00:00Z',sure:false};
test('history can record retrospectively without author certification',()=>{
 const f={...base,contactHistory:[event(),event('reply','site','По письму оставлен отрывок','2026-12-26'),event('check','page','Скачивания нет','2026-12-27')]};
 assert.equal(claimAllowed(f),false);assert.equal(autoClaimAllowed(f),false);
 assert.equal(f.status,'new');assert.equal(f.ownerEvidence,undefined);
 const q=queueFacts(f,today);assert.equal(q.proof,'unknown');assert.equal(q.last.at,'2026-12-25');assert.equal(q.reply.note,'По письму оставлен отрывок');assert.equal(q.manualCheck.note,'Скачивания нет');assert.equal(q.overdue,false);
 assert.equal(nextStep(f,today).k,'history');assert.equal(nextStep(f,today).wait,true);
 assert.equal(queueGroups([f],today,{filter:'contacted'}).length,1);assert.equal(queueGroups([f],today,{filter:'review'}).length,1);
 assert.deepEqual(piracySummary([f]),{fresh:0,work:1,gone:0,all:1});
});
test('retrospective contact blocks proposed automatic duplicate even on confirmed row; check alone does not',()=>{
 const f={...base,ownerEvidence:{kind:'full',at:'2026-12-24T00:00:00Z'}};
 assert.equal(nextStep({...f,contactHistory:[event('check','page','Не проверено')]},today).k,'site');
 assert.equal(nextStep({...f,contactHistory:[event()]},today).k,'history');
 assert.equal(claimAllowed({...f,contactHistory:[event()]}),true);
 assert.equal(nextStep({...f,status:'gone',contactHistory:[event()]},today),null);
});
test('history rejects future, impossible date, mismatched type/channel, missing note and oversized input',()=>{
 assert.equal(event('sent','site','','2026-12-28'),null);assert.equal(event('sent','site','','2026-02-30'),null);
 assert.equal(event('check','site','status'),null);assert.equal(event('reply','site',''),null);assert.equal(event('sent','page',''),null);assert.equal(event('__proto__','site','x'),null);assert.equal(event('sent','site','x'.repeat(1001)),null);
 assert.deepEqual(event('sent','site','  trim  '),{type:'sent',channel:'site',day:'2026-12-25',note:'trim'});
});
test('old records remain visible without synthetic duplicate; search cannot erase private history',()=>{
 const f={...base,status:'sent',sentAt:'2026-12-25T10:00:00Z',litnetAt:'2026-12-26T10:00:00Z',contactHistory:[event()]};
 assert.deepEqual(legacyHistory(f).map(x=>x.channel),['litnet']);
 assert.deepEqual(mergeObservation(f,{url:base.url,at:'2026-12-27T00:00:00Z',allegation:'unknown'},'search').contactHistory,f.contactHistory);
 assert.equal(historyOf(f).length,1);assert.equal(historyReview(f),true);
 assert.equal(queueFacts(f,today).last.to,'Литнету');
});
test('local append preserves unrelated fields and de-duplicates exact event',async()=>{
 globalThis.location=new URL('http://127.0.0.1/');globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
 try { const {createStore}=await import('../js/store.js');const store=createStore({colls:['w_piracy']});await store.init();await store.put('w_piracy',base);
  await store.appendPiracyHistory(base.id,event());await store.appendPiracyHistory(base.id,event());await store.appendPiracyHistory(base.id,event('reply','site','Ответ'));
  assert.deepEqual(store.data.w_piracy[0],{...base,contactHistory:[event(),event('reply','site','Ответ')]});
 }finally{delete globalThis.location;delete globalThis.localStorage;}
});
