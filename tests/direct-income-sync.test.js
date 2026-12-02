import test from 'node:test';
import assert from 'node:assert/strict';
import {pushToIncome} from '../direct/js/sync.js';
import {reportId} from '../js/parse.js';
test('Передача расходов: только полный запрошенный период, без перезаписи ручных отчетов',async()=>{
 const reports=[{id:reportId('direct_1','2026-11-16'),campaignId:'direct_1',start:'2026-11-16',end:'2026-11-22',src:'direct',spend:999},{id:reportId('direct_1','2026-11-23'),campaignId:'direct_1',start:'2026-11-23',end:'2026-11-29',src:'manual',spend:999}];
 const writes=[],app={ctx:()=>({today:'2026-11-30',settings:{direct:{}},data:{campaigns:[{id:'direct_1'}],reports}}),store:{putMany:async(c,rows)=>writes.push(...rows)}};
 await assert.rejects(pushToIncome(app,[{cid:1,date:'2026-11-22',cost:2,impr:10,clicks:1},{cid:1,date:'2026-11-24',cost:3,impr:10,clicks:1},{cid:1,date:'2026-11-30',cost:4,impr:10,clicks:1}],{'1':'direct_1'},'2026-11-23'),/Ручной отчёт/);
 assert.equal(writes.length,1);assert.equal(writes[0].start,'2026-11-30');assert.equal(writes[0].spend,4);
});

import {campaignDailySpend,directSpendConflicts,campaignMetrics} from '../js/calc.js';
test('overlapping manual report does not double count exact Direct days',()=>{
 const c={id:'a',src:'direct',start:'2026-11-23',end:'2026-11-30',budget:8000};
 const reports=[{campaignId:'a',start:'2026-11-23',end:'2026-11-25',spend:300},{campaignId:'a',src:'direct',start:'2026-11-24',end:'2026-11-25',spend:80,dailySpend:{'2026-11-24':80}}];
 assert.deepEqual(campaignDailySpend(c,reports,'2026-11-30'),{'2026-11-23':100,'2026-11-24':80,'2026-11-25':0});
 assert.equal(directSpendConflicts([c],reports,'2026-11-01','2026-11-30').length,1);
});
test('missing Direct report cannot use the configured budget as actual spend or calculate payback',()=>{
 const c={id:'a',src:'direct',start:'2026-11-23',end:'2026-11-30',budget:8000,scope:'all',baseMode:'value',baseValue:0};
 assert.deepEqual(campaignDailySpend(c,[],'2026-11-30'),{});
 const m=campaignMetrics(c,{sales:[],legacyDays:[],reports:[],campaigns:[c],dataEnd:'2026-11-30',today:'2026-11-30'});
 assert.equal(m.spendSource,'incomplete');assert.equal(m.payback,null);
});
test('duplicate linkage never overwrites a combined financial record',async()=>{
 const writes=[],app={ctx:()=>({today:'2026-11-30',settings:{direct:{}},data:{campaigns:[{id:'a'}],reports:[]}}),store:{putMany:async(c,rows)=>writes.push(...rows)}};
 await assert.rejects(pushToIncome(app,[{cid:1,date:'2026-11-30',cost:4,impr:1,clicks:1},{cid:2,date:'2026-11-30',cost:8,impr:1,clicks:1}],{'1':'a','2':'a'},'2026-11-30'),/Несколько кампаний/);
 assert.equal(writes.length,0);
});
test('partial manual overlap blocks the new weekly record, preserves previously imported cost',async()=>{
 const reports=[{id:'manual',campaignId:'a',start:'2026-11-25',end:'2026-11-26',spend:123},{id:reportId('a','2026-11-23'),campaignId:'a',start:'2026-11-23',end:'2026-11-29',src:'direct',spend:40,dailySpend:{'2026-11-24':40}}];
 const writes=[],app={ctx:()=>({today:'2026-11-30',settings:{direct:{}},data:{campaigns:[{id:'a'}],reports}}),store:{putMany:async(c,rows)=>writes.push(...rows)}};
 await assert.rejects(pushToIncome(app,[{cid:1,date:'2026-11-24',cost:5,impr:1,clicks:1}],{'1':'a'},'2026-11-23'),/Ручной отчёт/);
 assert.equal(writes.length,0);
});
test('fresh complete query confirms no-spend days within an imported week',async()=>{
 const writes=[],app={ctx:()=>({today:'2026-11-30',settings:{direct:{}},data:{campaigns:[{id:'a'}],reports:[]}}),store:{putMany:async(c,rows)=>writes.push(...rows)}};
 await pushToIncome(app,[{cid:1,date:'2026-11-24',cost:5,impr:1,clicks:1}],{'1':'a'},'2026-11-23');
 assert.equal(writes[0].end,'2026-11-29');assert.equal(writes[0].directCampaignId,'1');
});
