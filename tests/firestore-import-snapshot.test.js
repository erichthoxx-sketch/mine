import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshRestSalesSnapshot } from '../js/firestore-import-snapshot.js';
const now=()=>Date.parse('2026-12-24T21:00:00Z'),time='2026-12-24T21:00:00.123456Z',otherTime='2026-12-24T21:00:00.123457Z';
const project='test-finance',uid='fakeUid',token='test-placeholder-token',tx='ZmFrZS1yZWFkLW9ubHktdHg=';
const parent='projects/'+project+'/databases/(default)/documents/users/'+uid;
const doc=(name,id,fields={})=>({document:{name:parent+'/'+name+'/'+id,fields},readTime:time});
function storeMock(){
  const user={uid,getIdToken:async()=>token};
  return {mode:'firebase',user:{uid},auth:{currentUser:user},pending:{sales:false,books:false},db:{},F:{waitForPendingWrites:async()=>{}}};
}
const responseText=text=>({ok:true,status:200,body:new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(text));controller.close();}})});
const response=payload=>responseText(JSON.stringify(payload));
function transport(...payloads){
 const calls=[];
 const fetchImpl=async(url,params)=>{calls.push({url,params});const payload=payloads.shift();if(typeof payload==='function')return payload(url,params);return response(payload);};
 return {calls,fetchImpl};
}
function options(fetchImpl,extra={}){return {fetchImpl,now,timeoutMs:100,cleanupMs:20,...extra};}
const sales=[{transaction:tx},doc('sales','s1',{qty:{integerValue:'2'},price:{doubleValue:50},manual:{booleanValue:false},nested:{mapValue:{fields:{items:{arrayValue:{values:[{stringValue:'a'},{nullValue:null}]}}}}}}),{readTime:time,done:true}];
const books=[doc('books','b1',{title:{stringValue:'Synthetic book'}}),{readTime:time,done:true}];
test('Read-only consistent pair, immutable decoded values, owner paths only and rollback; no auth token in result',async()=>{
 const x=storeMock(),t=transport(sales,books,{});
 const out=await freshRestSalesSnapshot(x,project,options(t.fetchImpl));
 assert.deepEqual(out.sales,[{id:'s1',qty:2,price:50,manual:false,nested:{items:['a',null]}}]);assert.deepEqual(out.books,[{id:'b1',title:'Synthetic book'}]);
 assert.equal(out.readTime,'2026-12-24T21:00:00.123456000Z');assert.ok(Object.isFrozen(out)&&Object.isFrozen(out.sales)&&Object.isFrozen(out.sales[0].nested.items));
 assert.equal(JSON.stringify(out).includes(token),false);assert.equal(JSON.stringify(out).includes(tx),false);
 assert.equal(t.calls.length,3);assert.equal(t.calls[0].url,'https://firestore.googleapis.com/v1/'+parent+':runQuery');assert.equal(t.calls[1].url,t.calls[0].url);
 assert.deepEqual(JSON.parse(t.calls[0].params.body).newTransaction,{readOnly:{}});
 assert.deepEqual(JSON.parse(t.calls[0].params.body).structuredQuery.from,[{collectionId:'sales',allDescendants:false}]);
 assert.equal(JSON.parse(t.calls[1].params.body).transaction,tx);assert.deepEqual(JSON.parse(t.calls[1].params.body).structuredQuery.from,[{collectionId:'books',allDescendants:false}]);
 assert.ok(t.calls[2].url.endsWith('/documents:rollback'));assert.deepEqual(JSON.parse(t.calls[2].params.body),{transaction:tx});
 for(const c of t.calls){assert.equal(c.params.headers.Authorization,'Bearer '+token);assert.equal(c.params.redirect,'error');assert.equal(c.params.credentials,'omit');assert.equal(c.url.includes(token),false);}
 assert.equal(Object.hasOwn(x,'data'),false);
});
test('Empty query explicitly confirmed; final done marker optional for complete valid JSON stream',async()=>{
 const t=transport([{transaction:tx},{readTime:time}],[{readTime:time}],{});
 const out=await freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl));
 assert.deepEqual(out.sales,[]);assert.deepEqual(out.books,[]);
});
test('Reject out-of-owner documents, duplicate IDs, truncated/error streams, skipped rows, time mismatch and unconfirmed empty results',async()=>{
 const bad=[
 [{transaction:tx},{document:{name:parent.replace(uid,'other')+'/sales/s1',fields:{}},readTime:time}],
 [{transaction:tx},doc('sales','s1'),doc('sales','s1')],
 [{transaction:tx},{error:{code:403,message:'SECRET'}}],
 [{transaction:tx},{readTime:time,skippedResults:1}],
 [{transaction:tx},doc('sales','s1'),{done:true},doc('sales','s2')],
 [{transaction:tx},{done:true}],
 ];
 for(const raw of bad){
  const t=transport(raw,{});
  await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl)),/сервер|Сервер|коллекци|поток/);
  assert.equal(t.calls.length,2);assert.ok(t.calls[1].url.endsWith('/documents:rollback'));
 }
 const different=transport(sales,[{...doc('books','b1'),readTime:otherTime}],{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(different.fetchImpl)),/времени|время/);
 assert.equal(different.calls.length,3);
 const partial=transport(()=>responseText('[{"transaction":"'+tx+'"},'));
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(partial.fetchImpl)),/полный JSON/);assert.equal(partial.calls.length,1);
});
test('Reject unsupported/lossy field types, mismatched document id, stale time and prototype names',async()=>{
 for(const r of [
 doc('sales','s1',{qty:{integerValue:'9007199254740992'}}),
 doc('sales','s1',{date:{timestampValue:time}}),
 doc('sales','s1',{id:{stringValue:'different'}}),
 doc('sales','s1',JSON.parse('{"__proto__":{"stringValue":"x"}}')),
 {...doc('sales','s1'),readTime:'2026-12-23T21:00:00Z'},
 ]){
 const t=transport([{transaction:tx},r],{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl)));
 assert.equal(t.calls.length,2);
 }
});
test('Rule denial is not retried, no raw error or token in failure',async()=>{
 const t=transport(()=>({ok:false,status:403,text:async()=>token}));
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl)),e=>e.message.includes('не разрешил')&&!e.message.includes(token));
 assert.equal(t.calls.length,1);
 const deniedSecond=transport(sales,()=>({ok:false,status:403}),{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(deniedSecond.fetchImpl)),/не разрешил/);
 assert.equal(deniedSecond.calls.length,3);assert.ok(deniedSecond.calls[2].url.endsWith('/documents:rollback'));
});
test('Pending flags, absent metadata, or unconfirmed queue block before any read',async()=>{
 for(const pending of [{sales:true,books:false},{sales:false},{sales:false,books:false}]){
 const x=storeMock();x.pending=pending;
 if(pending.sales===false&&pending.books===false)x.F.waitForPendingWrites=async()=>{throw Error('private-error-token');};
 const t=transport(sales,books,{});
 await assert.rejects(freshRestSalesSnapshot(x,project,options(t.fetchImpl)),e=>!e.message.includes('private-error-token'));
 assert.equal(t.calls.length,0);
 }
});
test('Account change before token or after first read prevents the second query and never claims success',async()=>{
 const x=storeMock();x.auth.currentUser.getIdToken=async()=>{x.auth.currentUser={uid:'another'};x.user={uid:'another'};return token;};const t=transport(sales,books,{});
 await assert.rejects(freshRestSalesSnapshot(x,project,options(t.fetchImpl)),/Аккаунт изменился/);assert.equal(t.calls.length,0);
 const y=storeMock();const u=transport(async()=>{y.user={uid:'another'};y.auth.currentUser={uid:'another'};return response(sales);},books,{});
 await assert.rejects(freshRestSalesSnapshot(y,project,options(u.fetchImpl)),/Аккаунт изменился/);assert.equal(u.calls.length,1);
});
test('A pending local write appearing after first read blocks result and performs read-only cleanup',async()=>{
 const x=storeMock();const t=transport(sales,async()=>{x.pending.books=true;return response(books);},{});
 await assert.rejects(freshRestSalesSnapshot(x,project,options(t.fetchImpl)),/локальных/);
 assert.equal(t.calls.length,3);
 const y=storeMock();const u=transport(async()=>{y.pending.sales=true;return response(sales);},{});
 await assert.rejects(freshRestSalesSnapshot(y,project,options(u.fetchImpl)),/локальных/);
 assert.equal(u.calls.length,2);assert.ok(u.calls[1].url.endsWith('/documents:rollback'));
});
test('Timeout and cancellation abort fetch; hanging token never starts a query later',async()=>{
 const t=transport(async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('private')), {once:true})));
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl,{timeoutMs:6})),/сверка не подтверждена|HTTP-ответа/);
 assert.equal(t.calls.length,1);assert.equal(t.calls[0].params.signal.aborted,true);
 const x=storeMock();let resolveToken;
 x.auth.currentUser.getIdToken=()=>new Promise(r=>resolveToken=r);
 const z=transport(sales,books,{});
 await assert.rejects(freshRestSalesSnapshot(x,project,options(z.fetchImpl,{timeoutMs:6})),/истекло время/);resolveToken(token);
 await Promise.resolve();await Promise.resolve();assert.equal(z.calls.length,0);
 const abort=new AbortController();abort.abort();
 const k=transport(sales,books,{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(k.fetchImpl,{signal:abort.signal})),/отменена/);assert.equal(k.calls.length,0);
});

test('Account change during read-only cleanup cannot return a snapshot for the new user',async()=>{
 const x=storeMock();
 const t=transport(sales,books,async()=>{x.auth.currentUser={uid:'another'};x.user={uid:'another'};return response({});});
 await assert.rejects(freshRestSalesSnapshot(x,project,options(t.fetchImpl)),/Аккаунт изменился/);
 assert.equal(t.calls.length,3);
});

test('Reject a streamed response exceeding byte cap before reading the rest; cancel its reader',async()=>{
 const x=storeMock();let reads=0,cancels=0,textCalls=0;
 const chunk=new Uint8Array(80).fill(65);
 const oversized={ok:true,status:200,text:async()=>{textCalls++;return 'never';},body:{getReader:()=>({
  read:async()=>{reads++;return {done:false,value:chunk};},
  cancel:()=>{cancels++;},releaseLock:()=>{}
 })}};
 const t=transport(()=>oversized);
 await assert.rejects(freshRestSalesSnapshot(x,project,options(t.fetchImpl,{maxResponseBytes:100})),/размер/);
 assert.equal(reads,2);assert.equal(cancels,1);assert.equal(textCalls,0);assert.equal(t.calls.length,1);
 let opened=0;
 const pre=transport(()=>({ok:true,headers:{get:()=> '1000'},body:{getReader:()=>{opened++;throw Error('must not open');}}}));
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(pre.fetchImpl,{maxResponseBytes:100})),/размер/);
 assert.equal(opened,0);
});
test('Legitimate progressing readTime is conservatively rejected with precise non-network reason',async()=>{
 const raw=[{transaction:tx},doc('sales','s1'),{...doc('sales','s2'),readTime:otherTime},{readTime:otherTime,done:true}];
 const t=transport(raw,{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl)),/разные отметки времени.*не ошибка связи/);
 assert.equal(t.calls.length,2);assert.ok(t.calls[1].url.endsWith('/documents:rollback'));
});
test('Missing, malformed or misplaced transaction handles never trigger the second data query',async()=>{
 for(const raw of [[doc('sales','s1')],[{transaction:'?bad!'},{readTime:time}],[{transaction:'A'},{readTime:time}],[{readTime:time},{transaction:tx}]]){
 const t=transport(raw,{});
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl)),/транзакц|снимок/);
 assert.equal(t.calls.length,1);
 }
});
test('Asynchronous local-write queue is not an edit lock: new pending write during wait stops before token or HTTP',async()=>{
 const x=storeMock();let finish,tokenCalls=0;
 x.F.waitForPendingWrites=()=>new Promise(resolve=>{finish=resolve;});
 x.auth.currentUser.getIdToken=async()=>{tokenCalls++;return token;};
 const t=transport(sales,books,{});
 const p=freshRestSalesSnapshot(x,project,options(t.fetchImpl));
 await Promise.resolve();assert.equal(typeof finish,'function');
 x.pending.books=true;finish();
 await assert.rejects(p,/локальных незаписанных/);assert.equal(tokenCalls,0);assert.equal(t.calls.length,0);
});
test('A pending stream body read is cancelled at deadline without reading another collection',async()=>{
 let cancelCalls=0,resolveRead;
 const t=transport(()=>({ok:true,body:{getReader:()=>({
  read:()=>new Promise(resolve=>{resolveRead=resolve;}),cancel:()=>{cancelCalls++;resolveRead?.({done:true});},releaseLock:()=>{}
 })}}));
 await assert.rejects(freshRestSalesSnapshot(storeMock(),project,options(t.fetchImpl,{timeoutMs:8})),/истекло время|отменена/);
 assert.equal(cancelCalls,1);assert.equal(t.calls.length,1);
});
