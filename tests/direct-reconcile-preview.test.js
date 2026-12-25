import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileMetricDiff } from '../js/views/direct-reconcile.js';
import { parseOfficialDirectReport,prepareDirectReconcile } from '../js/direct-reconcile.js';
const header='День,Название кампании,№ Кампании,"Расход, ₽",Клики,Конверсии,"CR, %","CPA, ₽",Показы';
const row=(date,id,cost,clicks=1,impr=10)=>[date,'Тест',id,cost,clicks,3,100,10,impr].join(',');
const csv=header+'\n'+row('21.12.2026','123','100.00',10,100)+'\n'+row('22.12.2026','123','10.00')+'\nИтого,,,110.00,11,6,54.55,18.33,110';
const attestation={directId:'123',account:'test',accountConfirmed:true,from:'2026-12-21',to:'2026-12-22',exVat:true,vatPercent:22,today:'2026-12-24'};
const args={csv,attestation,campaign:{id:'own'},links:{123:'own'},configuredAccount:'test',knownCampaignIds:[123],reports:[]};
const prior={id:'r_own_2026-12-21',campaignId:'own',start:'2026-12-21',end:'2026-12-23',spend:150,dailySpend:{'2026-12-21':100,'2026-12-22':20,'2026-12-23':30},src:'direct',directCampaignId:'123',clicks:20,impressions:200};
test('Official CSV strict single campaign and totals, exact VAT once; mixed conversion data never becomes purchases',()=>{
 const x=prepareDirectReconcile(args);assert.equal(x.previewOnly,true);assert.equal(x.source.costExVat,110);assert.equal(x.source.costIncVat,134.2);assert.equal(x.plans[0].after.spend,134.2);
 assert.equal(x.plans[0].after.dailySpend['2026-12-21'],122);assert.equal(x.plans[0].after.clicks,11);assert.equal(Object.hasOwn(x.plans[0].after,'conversions'),false);
});
test('Reject incorrect account, unconfirmed VAT, malformed campaign, edited totals and duplicate mappings',()=>{
 assert.throws(()=>prepareDirectReconcile({...args,configuredAccount:'different'}),/аккаунт/);
 assert.throws(()=>prepareDirectReconcile({...args,attestation:{...attestation,exVat:false}}),/НДС/);
 assert.throws(()=>prepareDirectReconcile({...args,csv:csv.replace('22.12.2026,Тест,123','22.12.2026,Тест,wrong')}),/строка/);
 assert.throws(()=>prepareDirectReconcile({...args,csv:csv.replace('Итого,,,110.00','Итого,,,111.00')}),/итогом/);
 assert.throws(()=>prepareDirectReconcile({...args,links:{123:'own',456:'own'}}),/однозначной/);
});
test('Partial incoming dates merge only exact entries, preserve old later day and metrics, repeating is idempotent',()=>{
 const x=prepareDirectReconcile({...args,reports:[prior]});assert.equal(x.delta,14.2);assert.equal(x.plans[0].after.dailySpend['2026-12-23'],30);assert.equal(x.plans[0].after.end,'2026-12-23');assert.equal(x.plans[0].after.clicks,20);assert.equal(x.plans[0].metricsComplete,false);
 assert.equal(prepareDirectReconcile({...args,reports:[x.plans[0].after]}).plans.length,0);
 assert.equal(prior.spend,150);
});
test('Unknown holes block new report extension; explicit zero is accepted',()=>{
 const c=header+'\n'+row('23.12.2026','123','0.00',0,0)+'\nИтого,,,0.00,0,3,0,0,0';
 const x=prepareDirectReconcile({...args,csv:c,attestation:{...attestation,to:'2026-12-23'}});
 assert.equal(x.plans.length,0);assert.equal(x.blocked.length,1);assert.deepEqual(x.source.missingDates,['2026-12-21','2026-12-22']);
 const y=prepareDirectReconcile({...args,csv:c,attestation:{...attestation,to:'2026-12-23'},reports:[prior]});assert.equal(y.plans[0].after.dailySpend['2026-12-23'],0);assert.equal(y.plans[0].after.dailySpend['2026-12-21'],100);
});
test('Manual overlap, ambiguous report ID and incorrect old daily balance block update',()=>{
 for(const bad of [{...prior,src:'manual'},{...prior,directCampaignId:'456'},{...prior,spend:999}]){
 const x=prepareDirectReconcile({...args,reports:[bad]});assert.equal(x.plans.length,0);assert.equal(x.blocked.length,1);
 }
 const x=prepareDirectReconcile({...args,reports:[prior,{id:'manual',campaignId:'own',start:'2026-12-22',end:'2026-12-24',spend:10}]});assert.equal(x.plans.length,0);assert.equal(x.blocked.length,1);
});

test('Reject malformed quoting even if permissive parser would recover plausible totals',()=>{
 for(const bad of [
   csv+'\n"unclosed',
   csv.replace('21.12.2026,Тест,123','21.12.2026,Те"ст,123'),
   csv.replace('21.12.2026,Тест,123','21.12.2026,"Тест"x,123'),
 ]) assert.throws(()=>prepareDirectReconcile({...args,csv:bad}),/кавычк|Кавычк/);
 const quoted=csv.replace('21.12.2026,Тест,123','21.12.2026,"Тест ""книга""",123');
 assert.equal(prepareDirectReconcile({...args,csv:quoted}).plans.length,1);
});
test('Existing daily holes must be repaired explicitly, no zero inference',()=>{
 const hole={...prior,spend:130,dailySpend:{'2026-12-21':100,'2026-12-23':30}};
 const missing=header+'\n'+row('21.12.2026','123','100.00',10,100)+'\nИтого,,,100.00,10,3,50,20,100';
 const bad=prepareDirectReconcile({...args,csv:missing,reports:[hole]});
 assert.equal(bad.plans.length,0);assert.equal(bad.blocked.length,1);assert.equal(bad.reconciled.rows,0);assert.equal(bad.reconciled.costExVat,0);
 const fix=prepareDirectReconcile({...args,reports:[hole]});
 assert.equal(fix.plans[0].after.dailySpend['2026-12-22'],12.2);assert.equal(fix.plans[0].after.dailySpend['2026-12-23'],30);
});
test('Full coverage exposes metrics-only changes and partial differing VAT provenance is blocked',()=>{
 const exact={...prior,end:'2026-12-22',spend:134.2,sourceVatPercent:22,dailySpend:{'2026-12-21':122,'2026-12-22':12.2}};
 const x=prepareDirectReconcile({...args,reports:[exact]});
 assert.equal(x.delta,0);assert.equal(x.plans.length,1);assert.equal(x.plans[0].metricsChanged,true);assert.equal(x.plans[0].after.clicks,11);
 assert.equal(prepareDirectReconcile({...args,reports:[x.plans[0].after]}).plans.length,0);
 const oldVat={...prior,sourceVatPercent:20};
 const blocked=prepareDirectReconcile({...args,reports:[oldVat]});assert.equal(blocked.plans.length,0);assert.equal(blocked.blocked.length,1);
 const full=prepareDirectReconcile({...args,reports:[{...exact,sourceVatPercent:20}]});assert.equal(full.plans.length,1);assert.equal(full.plans[0].after.sourceVatPercent,22);
});
test('Reconciled amounts include only unblocked weeks, raw file total remains separate',()=>{
 const week2=row('28.12.2026','123','10.00');
 const multi=csv.replace('\nИтого,,,110.00,11,6,54.55,18.33,110','\n'+week2+'\nИтого,,,120.00,12,9,75,13.33,120');
 const manually={id:'manual',campaignId:'own',start:'2026-12-28',end:'2026-12-28',src:'manual',spend:10};
 const x=prepareDirectReconcile({...args,csv:multi,attestation:{...attestation,to:'2026-12-28',today:'2026-12-28'},reports:[manually]});
 assert.equal(x.source.costExVat,120);assert.equal(x.reconciled.weeks,1);assert.equal(x.reconciled.costExVat,110);assert.equal(x.reconciled.costIncVat,134.2);assert.equal(x.blocked.length,1);
});

test('Hostile prior metrics render as unknown, never injected HTML',()=>{
 const exact={...prior,end:'2026-12-22',spend:134.2,sourceVatPercent:22,dailySpend:{'2026-12-21':122,'2026-12-22':12.2},clicks:'<img src=x onerror=alert(1)>',impressions:'<script>bad()</script>'};
 const p=prepareDirectReconcile({...args,reports:[exact]});
 const html=reconcileMetricDiff(p.plans[0]);
 assert.equal(html,'<span class="sub">показы: — → 110; клики: — → 11</span>');
 assert.equal(html.includes('<script>'),false);assert.equal(html.includes('onerror'),false);
});
test('Reject unsafe aggregate click or impression totals, despite individually valid integers',()=>{
 const huge=String(Number.MAX_SAFE_INTEGER);
 for(const values of [[huge,10],[1,huge]]){
  const payload=header+'\n'+row('21.12.2026','123','100.00',...values)+'\n'+row('22.12.2026','123','10.00',1,1)+'\nИтого,,,110.00,'+(values[0]===huge?huge:'2')+',6,54.55,18.33,'+(values[1]===huge?huge:'11');
  assert.throws(()=>prepareDirectReconcile({...args,csv:payload}),/вне диапазона/);
 }
});
test('Prior textual account is compared normalized; malformed account type blocks rather than throws TypeError',()=>{
 const known=prepareDirectReconcile({...args,reports:[{...prior,sourceAccount:' TEST '}]});
 assert.equal(known.plans.length,1);
 const malformed=prepareDirectReconcile({...args,reports:[{...prior,sourceAccount:{name:'test'}}]});
 assert.equal(malformed.plans.length,0);assert.equal(malformed.blocked.length,1);
});

test('Report Wizard exact schema: grand total first, three campaigns (one explicit zero); select exact ID after validating all',()=>{
 const first='Итого,,,125.00,14,9,64.29,13.89,140';
 const three=[row('21.12.2026','123','100.00',10,100),row('21.12.2026','456','15.00',3,30),row('22.12.2026','123','10.00'),row('22.12.2026','789','0.00',0,0).replace(',0,3,100,10,0',',0,0,0,0,0')];
 const payload=[header,first,...three].join('\n');
 const x=prepareDirectReconcile({...args,csv:payload});
 assert.deepEqual(x.source.fileTotal,{campaigns:3,rows:4,costExVat:125,costIncVat:152.5});
 assert.equal(x.source.costExVat,110); assert.equal(x.source.costIncVat,134.2);
 assert.deepEqual(x.source.rows.map(r=>r.date),['2026-12-21','2026-12-22']);
 assert.equal(x.plans[0].after.spend,134.2);
 assert.equal(JSON.stringify(x).includes('conversions'),false);
 const trailing=[header,...three,first].join('\n');
 assert.deepEqual(prepareDirectReconcile({...args,csv:trailing}),x);
 const other=prepareDirectReconcile({...args,csv:payload,attestation:{...attestation,directId:'789'},links:{789:'own'},knownCampaignIds:[789]});
 assert.equal(other.source.costExVat,0); assert.deepEqual(other.source.missingDates,['2026-12-21']);
 assert.equal(other.blocked.length,1); // no zero inferred for the missing date
 assert.throws(()=>prepareDirectReconcile({...args,csv:payload,attestation:{...attestation,directId:'999'}}),/нет строк выбранной/);
});
test('Reject duplicate or middle grand total and mismatches outside selected campaign, including conversion checksum',()=>{
 const three=[row('21.12.2026','123','100.00',10,100),row('22.12.2026','456','10.00',1,10)];
 const total='Итого,,,110.00,11,6,54.55,18.33,110';
 const good=[header,total,...three].join('\n');
 for (const bad of [good+'\n'+total,[header,three[0],total,three[1]].join('\n')]) assert.throws(()=>prepareDirectReconcile({...args,csv:bad}),/итоговая строка/);
 for (const bad of [good.replace('110.00,11,6','111.00,11,6'),good.replace('110.00,11,6','110.00,12,6'),good.replace('110.00,11,6','110.00,11,7'),good.replace(',18.33,110',',18.33,111'),good.replace('456,10.00','456,11.00')]) assert.throws(()=>prepareDirectReconcile({...args,csv:bad}),/итогом/);
 assert.throws(()=>prepareDirectReconcile({...args,csv:good+'\n'+three[1]}),/строка/);
 assert.throws(()=>prepareDirectReconcile({...args,csv:good.replace('22.12.2026,Тест,456','23.12.2026,Тест,456')}),/строка/);
});
