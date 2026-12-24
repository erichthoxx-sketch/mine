import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { platformCatalogCheck, bookPlatformObservations } from '../js/calc.js';
import { N } from '../js/ui.js';
import { savePlatformCatalog } from '../js/book-catalog.js';
import { weeklyPortfolioSummary } from '../direct/js/portfolio.js';
const row=(date,platform,royalty,price=100)=>({date,bookId:'b',book:'Тест',platform,royalty,qty:1,kind:'sale',price});
test('Цена сделки не подменяет цену витрины, источники независимы',()=>{
 const b={id:'b',platformMetaLitnet:{price:189,checkedAt:'2026-12-23',status:'продается',source:'author-dashboard'}};
 const rows=bookPlatformObservations(b,[row('2026-12-23','Литнет',50,120),row('2026-12-24','Литгород',50,90)],'2026-12-24');
 const lt=rows.find(x=>x.platform==='Литнет'),lg=rows.find(x=>x.platform==='Литгород');
 assert.deepEqual(lt.prices,[120]);assert.equal(lt.catalog.price,189);assert.equal(lg.catalog,undefined);assert.deepEqual(lg.prices,[90]);
});
test('Draft and stopped plans do not inflate active API limits; prior spend is counted',()=>{
 const today='2026-12-24',now=Date.parse(today+'T12:00Z'),campaigns=[
 {id:1,state:'ON',status:'ACCEPTED',budget:{kind:'week',amount:12500}},
 {id:2,state:'OFF',status:'DRAFT',budget:{kind:'week',amount:5000}},
 {id:3,state:'OFF',status:'DRAFT',budget:{kind:'week',amount:1750}}];
 const stats={at:today+'T10:00:00Z',spendFrom:'2026-12-21',spendTo:today,daily:[]};
 const args={week:'2026-12-21',today,now,stats,campaigns};
 const x=weeklyPortfolioSummary(args);assert.equal(x.own,15250);assert.equal(x.activeApiLimit,15250);assert.equal(x.rows.find(r=>r.id==='2').cap,null);assert.equal(x.remaining,15250);
 const y=weeklyPortfolioSummary({...args,stats:{...stats,daily:[{date:'2026-12-23',cid:2,cost:120}]}});
 assert.equal(y.own,15370);assert.equal(y.activeLimit,15250);assert.equal(y.inactiveSpent,120);assert.equal(y.spent,120);assert.equal(y.remaining,15250);
 const unknown=weeklyPortfolioSummary({...args,campaigns:[...campaigns,{id:4,state:'ON',budget:{kind:'week',amount:7000}}]});assert.equal(unknown.own,15250);
 const z=weeklyPortfolioSummary({...args,plan:{own:20000,allocations:{2:1000}}});
 assert.equal(z.own,20000);assert.equal(z.rows.find(r=>r.id==='2').cap,1000);
});

test('Витрина записывается отдельным полем и не заменяет историю или другую площадку',()=>{
 const source=readFileSync(new URL('../js/views/books.js',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf("acts['book.catalog']"),source.indexOf("acts['book.new']"));
 assert.match(fn,/platformCatalogCheck/);
 assert.match(fn,/savePlatformCatalog\(a\.store,d\.id,field,record,b\[field\],\{expectedUid:openedUid\}\)/);
 assert.doesNotMatch(fn,/store\.put/);assert.match(fn,/checkedAt>record\.checkedAt/);
});

test('Проверка витрины принимает реальную дату и пустую цену, отклоняет мусор и невозможные даты',()=>{
 const base={platform:'litnet',price:N('189,50'),checkedAt:'2026-12-24',status:'Завершена, продается',source:'кабинет'};
 const check=platformCatalogCheck(base,'2026-12-24');
 assert.equal(check.record.price,189.5);assert.equal(check.field,'platformMetaLitnet');
 assert.equal(platformCatalogCheck({...base,price:N('')},'2026-12-24').record.price,null);
 assert.throws(()=>platformCatalogCheck({...base,price:N('мусор')},'2026-12-24'),/Проверь/);
 assert.throws(()=>platformCatalogCheck({...base,checkedAt:'2026-02-31'},'2026-12-24'),/Проверь/);
 assert.throws(()=>platformCatalogCheck({...base,checkedAt:'2026-12-25'},'2026-12-24'),/Проверь/);
 assert.throws(()=>platformCatalogCheck({...base,source:'x'.repeat(301)},'2026-12-24'),/Проверь/);
 assert.throws(()=>platformCatalogCheck({...base,price:100001},'2026-12-24'),/Проверь/);
});

test('Проверка обновляет только свое поле и отклоняет конфликт версий',async()=>{
 const field='platformMetaLitnet',old={checkedAt:'2026-12-23',price:189},current={checkedAt:'2026-12-24',price:199},record={checkedAt:'2026-12-24',price:189};
 let writes=[];
 const local={mode:'local',data:{books:[{id:'b',[field]:old,platformMetaLitgorod:{price:150},priceHistory:[{price:170}]}]},patch:async (coll,id,values)=>{writes.push(values);}};
 await savePlatformCatalog(local,'b',field,record,old);
 assert.deepEqual(writes,[{[field]:record}]);
 local.data.books[0][field]=current;
 await assert.rejects(savePlatformCatalog(local,'b',field,record,old),/изменилась/);
 assert.equal(writes.length,1);
});
test('Транзакция Firestore сравнивает ожидаемую версию и не записывает при конфликте или зависании',async()=>{
 const field='platformMetaLitnet',old={checkedAt:'2026-12-23',price:189},current={checkedAt:'2026-12-24',price:199},record={checkedAt:'2026-12-24',price:189};
 Object.defineProperty(globalThis.navigator,'onLine',{configurable:true,value:true});
 let stored=old,writes=0;
 const store={mode:'firebase',user:{uid:'u'},pending:{},db:{},data:{books:[]},F:{
  doc:()=>({}),runTransaction:async (_,fn)=>fn({get:async()=>({exists:()=>true,data:()=>({[field]:stored})}),update:()=>{writes++;}})
 }};
 await savePlatformCatalog(store,'b',field,record,old);assert.equal(writes,1);
 stored=current;
 await assert.rejects(savePlatformCatalog(store,'b',field,record,old),/изменилась/);assert.equal(writes,1);
 store.F.runTransaction=()=>new Promise(()=>{});
 await assert.rejects(savePlatformCatalog(store,'b',field,record,current,{timeoutMs:5}),/не подтвердил/);assert.equal(writes,1);
});

test('Старая открытая форма не пишет другому пользователю, позднее подтверждение старого аккаунта не считается успехом текущего',async()=>{
 const field='platformMetaLitnet',record={checkedAt:'2026-12-24',price:189};
 Object.defineProperty(globalThis.navigator,'onLine',{configurable:true,value:true});
 let writes=0,transactions=0;
 const store={mode:'firebase',user:{uid:'new'},pending:{},db:{},data:{books:[]},F:{
  doc:()=>({}),runTransaction:async (_,fn)=>{transactions++;await fn({get:async()=>({exists:()=>true,data:()=>({})}),update:()=>{writes++;}});store.user.uid='new';}
 }};
 await assert.rejects(savePlatformCatalog(store,'b',field,record,undefined,{expectedUid:'old'}),/Аккаунт изменился/);
 assert.equal(writes,0);assert.equal(transactions,0);
 store.user.uid='old';
 await assert.rejects(savePlatformCatalog(store,'b',field,record,undefined,{expectedUid:'old'}),/Аккаунт изменился во время сохранения/);
 assert.equal(writes,1);assert.equal(transactions,1);
});
