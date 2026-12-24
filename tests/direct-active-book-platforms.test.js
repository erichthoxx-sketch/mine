import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { bookPlatformObservations } from '../js/calc.js';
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
 const x=weeklyPortfolioSummary(args);assert.equal(x.own,15250);assert.equal(x.rows.find(r=>r.id==='2').cap,null);assert.equal(x.remaining,15250);
 const y=weeklyPortfolioSummary({...args,stats:{...stats,daily:[{date:'2026-12-23',cid:2,cost:120}]}});
 assert.equal(y.own,15370);assert.equal(y.activeLimit,15250);assert.equal(y.inactiveSpent,120);assert.equal(y.spent,120);assert.equal(y.remaining,15250);
 const z=weeklyPortfolioSummary({...args,plan:{own:20000,allocations:{2:1000}}});
 assert.equal(z.own,20000);assert.equal(z.rows.find(r=>r.id==='2').cap,1000);
});

test('Витрина записывается отдельным полем и не заменяет историю или другую площадку',()=>{
 const source=readFileSync(new URL('../js/views/books.js',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf("acts['book.catalog']"),source.indexOf("acts['book.new']"));
 assert.match(fn,/platformMetaLitnet/);assert.match(fn,/platformMetaLitgorod/);
 assert.match(fn,/store\.patch\('books',d\.id,\{\[field\]/);
 assert.doesNotMatch(fn,/store\.put/);assert.match(fn,/checkedAt>checkedAt/);
});
