import test from 'node:test';
import assert from 'node:assert/strict';
import {pushToIncome} from '../direct/js/sync.js';
import {reportId} from '../js/parse.js';
test('Передача расходов: только полный запрошенный период, без перезаписи ручных отчетов',async()=>{
 const reports=[{id:reportId('direct_1','2026-11-16'),campaignId:'direct_1',start:'2026-11-16',end:'2026-11-22',src:'direct',spend:999},{id:reportId('direct_1','2026-11-23'),campaignId:'direct_1',start:'2026-11-23',end:'2026-11-29',src:'manual',spend:999}];
 const writes=[],app={ctx:()=>({today:'2026-11-30',settings:{direct:{}},data:{campaigns:[{id:'direct_1'}],reports}}),store:{putMany:async(c,rows)=>writes.push(...rows)}};
 await pushToIncome(app,[{cid:1,date:'2026-11-22',cost:2,impr:10,clicks:1},{cid:1,date:'2026-11-24',cost:3,impr:10,clicks:1},{cid:1,date:'2026-11-30',cost:4,impr:10,clicks:1}],{'1':'direct_1'},'2026-11-23');
 assert.equal(writes.length,1);assert.equal(writes[0].start,'2026-11-30');assert.equal(writes[0].spend,4);
});
