import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../js/store.js',import.meta.url),'utf8');
const method = src.slice(src.indexOf('  async prepareSalesImport()'),src.indexOf('  async _write(coll',src.indexOf('  async prepareSalesImport()')));
const realSetTimeout=setTimeout;
const Store=new Function('setTimeout','clearTimeout','navigator','return class {'+method+'}')(
 (fn,ms)=>realSetTimeout(fn,Math.max(1,ms/1000)),clearTimeout,{onLine:true}
);
const snap=(name,fromCache,hasPendingWrites)=>({metadata:{fromCache,hasPendingWrites},docs:[{id:name,data:()=>({x:1})}]});
function mock(scenario) {
 const x=new Store();x.user={uid:'id'};x.pending={};x.loaded={sales:true,books:true};x.data={sales:['old'],books:['old']};x.emit=()=>{};
 let unsub=0,calls=0;
 x.F={collection:(_db,...parts)=>parts.at(-1),getDocsFromServer:()=>new Promise(()=>{}),onSnapshot:(name,opts,cb,err)=>{calls++;assert.equal(opts.includeMetadataChanges,true);scenario(name,opts,cb,err,x);return ()=>unsub++;}};
 return {x,get:()=>({unsub,calls})};
}
test('Два новых серверных события после таймаута прямого запроса, даже если изменились только метаданные',async()=>{
 const {x,get}=mock((name,opts,cb)=>{cb(snap(name,true,false));realSetTimeout(()=>cb(snap(name,false,false)),1);});
 await x.prepareSalesImport();
 assert.deepEqual(x.data,{sales:[{id:'sales',x:1}],books:[{id:'books',x:1}]});
 assert.deepEqual(get(),{unsub:2,calls:2});
});
test('Кэш или незаписанные локальные изменения никогда не становятся серверным подтверждением',async()=>{
 for(const scenario of [(name,opts,cb)=>cb(snap(name,true,false)),(name,opts,cb)=>cb(snap(name,false,true)),(name,opts,cb)=>cb(snap(name,name==='books',false))]){
  const {x,get}=mock(scenario);
  await assert.rejects(x.prepareSalesImport(),/Не удалось сверить/);
  assert.deepEqual(x.data,{sales:['old'],books:['old']});
  assert.deepEqual(get(),{unsub:4,calls:4});
 }
});
test('Смена пользователя во время нового слушателя прекращает импорт и снимает подписки',async()=>{
 const {x,get}=mock((name,opts,cb,err,x)=>{x.user.uid='changed';cb(snap(name,false,false));});
 await assert.rejects(x.prepareSalesImport(),/Аккаунт изменился/);
 assert.deepEqual(x.data,{sales:['old'],books:['old']});assert.equal(get().unsub,get().calls);
});
