import test from 'node:test';
import assert from 'node:assert/strict';
import {piracyDomain,piracyPlaceCandidates,mergePiracyPlaces,readExcludedSites,applyPiracyPlaces} from '../direct/js/piracy-places.js';
test('only domains from accepted workshop findings, preserving subdomains and excluding legitimate sites',()=>{
 const rows=piracyPlaceCandidates([
 {url:'https://WWW.pirate.example/novel',sure:true,title:'A',why:'добавлено вручную'},
 {url:'https://pirate.example/other',sure:true,title:'B',status:'gone'},
 {url:'https://mirror.pirate.example/read',sure:true},
 {url:'https://litnet.com/book',sure:true},{url:'https://sub.yandex.ru/page',sure:true},
 {url:'https://unknown.example/book',sure:false},{url:'https://dismissed.example/book',sure:true,status:'skip'},
 {url:'https://127.0.0.1/x',sure:true}
 ]);
 assert.deepEqual(rows.map(x=>x.domain),['mirror.pirate.example','pirate.example']);
 assert.equal(rows[1].count,2);assert.equal(rows[1].manual,true);
 assert.equal(piracyDomain('https://www.пример.рф/a'),'xn--e1afmkfd.xn--p1ai');
});
test('existing website, app and network exclusions remain unchanged',()=>{
 assert.deepEqual(mergePiracyPlaces(['old.example','com.game.app/','PIRATE.example'],['pirate.example','another.example']),{next:['old.example','com.game.app/','PIRATE.example','another.example'],added:['another.example']});
 assert.throws(()=>mergePiracyPlaces(undefined,['pirate.example']),/прочитать/);
 assert.throws(()=>mergePiracyPlaces(Array.from({length:1000},(_,i)=>'old'+i+'.example'),['pirate.example']),/1000/);
});
test('absent exclusion field is not an empty list',()=>{
 assert.throws(()=>readExcludedSites({Id:71,Type:'UNIFIED_CAMPAIGN'},71),/не вернул/);
 assert.deepEqual(readExcludedSites({Id:71,Type:'UNIFIED_CAMPAIGN',ExcludedSites:null},71),[]);
});
test('write is limited to exclusions and verifies the result, preserving prior entries',async()=>{
 const calls=[];let items=['old.example'];
 const r=await applyPiracyPlaces(async(method,p)=>{
 calls.push({method,p});
 if(method==='get')return {Campaigns:[{Id:71,Type:'UNIFIED_CAMPAIGN',State:'ON',ExcludedSites:{Items:items}}]};
 items=p.Campaigns[0].ExcludedSites.Items;
 return {UpdateResults:[{Id:71}]};
 },71,['pirate.example']);
 assert.deepEqual(calls.map(x=>x.method),['get','update','get']);
 assert.deepEqual(calls[1].p,{Campaigns:[{Id:71,ExcludedSites:{Items:['old.example','pirate.example']}}]});
 assert.equal(r.verified,true);
});
test('ignored update does not report successful exclusion',async()=>{
 const r=await applyPiracyPlaces(async method=>method==='get'?{Campaigns:[{Id:71,Type:'UNIFIED_CAMPAIGN',State:'ON',ExcludedSites:null}]}:{UpdateResults:[{Id:71,Warnings:[{Message:'ignored'}]}]},71,['pirate.example']);
 assert.equal(r.verified,false);assert.deepEqual(r.warnings,['ignored']);
});
