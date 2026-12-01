import test from 'node:test';
import assert from 'node:assert/strict';
import {prevMonth,monthSummary,monthLetter,manuscriptMonth,monthDataReady,MONTH_COLLECTIONS} from '../writer/js/monthcalc.js';
const sale=(date,royalty,book='Книга')=>({date,royalty,book,qty:1,price:royalty*2,kind:'sale'});
test('Месяц: единая экономика, плановые вышедшие главы, Rocket, переходящие кампании',()=>{
 assert.equal(prevMonth('2027-01-03'),'2026-12');
 const data={settings:{taxRate:4,taxBase:'gross'},sales:[sale('2026-09-11',40000),sale('2026-10-30',50000),sale('2026-10-31',10000)],w_books:[{title:'Книга',history:{'2026-09-30':100000,'2026-10-31':220000,'2026-11-02':230000},published:{'Глава 1':'2026-10-03'},pub:{'Глава 1':{litgorod:{date:'2026-10-09'}},'Глава 2':{litnet:{date:'2026-10-10',planned:true}},'Глава 3':{litnet:{date:'2026-11-01',planned:true}}}}],campaigns:[{id:'c',channel:'litnet',start:'2026-09-29',end:'2026-10-08',budget:10000}],reports:[{campaignId:'c',start:'2026-09-29',end:'2026-10-08',spend:10000}],months:[{id:'2026-10',rocketFee:2000,extraAdSpend:500}],w_piracy:[{foundAt:'2026-10-12',status:'gone',goneAt:'2026-10-20'}]};
 const s=monthSummary(data,'2026-10');
 assert.deepEqual([s.income,s.incomePrev,s.chars,s.chapters,s.spend,s.found,s.gone],[60000,40000,120000,2,8500,1,1]);
 assert.equal(s.finance.rocketFee,2000);assert.equal(s.finance.net,44700);
 const L=monthLetter(s);assert.equal(L.subject,'Итог месяца: октябрь 2026');assert.match(L.text,/120 000 знаков/);assert.match(L.text,/Rocket: 2 000 ₽/);assert.match(L.text,/Чистый доход: 44 700 ₽/);
});
test('Неполная история и отсутствующая комиссия не превращаются в нули',()=>{
 const s=monthSummary({w_books:[{title:'Книга',history:{'2026-11-30':150000}}]},'2026-11');
 const L=monthLetter(s);assert.match(L.subject,/предварительный/);assert.match(L.text,/недостаточно истории/);assert.match(L.text,/Rocket: ещё не внесён/);assert.doesNotMatch(L.text,/Прирост рукописей: 0 знаков/);
});
test('Начало месяца из истории версий и конец месяца вместо сегодняшнего объёма',()=>{
 const b={history:{'2026-11-30':150000,'2026-12-01':170000},monthStart:{from:'2026-11-01',chars:20000},pub:{'Глава 1':{'Литнет':{date:'2026-11-29',planned:true}},'Глава 2':{'Литнет':{date:'2026-12-01',planned:true}}}};
 assert.deepEqual(manuscriptMonth(b,'2026-11'),{chars:130000,chapters:1,complete:true});
});
test('Готовность письма: все коллекции с сервера, а не только список книг',()=>{
 const store={mode:'firebase',user:{uid:'test'},settingsServerLoaded:true,sync:'ok',loaded:Object.fromEntries(MONTH_COLLECTIONS.map(k=>[k,true])),pending:{}};
 assert.equal(monthDataReady(store),true);
 assert.equal(monthDataReady({...store,loaded:{...store.loaded,months:false}}),false);
 assert.equal(monthDataReady({...store,pending:{sales:true}}),false);
 assert.equal(monthDataReady({...store,settingsServerLoaded:false}),false);
});

test('Расход переходящего отчёта распределяется так же, как в Доходах, а не целиком в старый месяц',()=>{
 const data={campaigns:[{id:'x',channel:'litnet',start:'2026-11-29',end:'2026-12-05',budget:7000}],reports:[{campaignId:'x',start:'2026-11-29',end:'2026-12-05',spend:3000}],months:[{id:'2026-11',rocketFee:0}]};
 const s=monthSummary(data,'2026-11','2026-12-01');assert.equal(s.spend,2000);assert.equal(s.rocketKnown,true);
});
