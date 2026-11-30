import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalDiaryWindow,diaryAdvice} from '../direct/js/diary-display.js';
import {readFileSync} from 'node:fs';
const camp={id:1,start:'2026-11-07',state:'ON',goal:7};
const stats={at:'2026-11-29T00:00:00Z',mErr:'temporary failure',spendFrom:'2026-11-07',spendTo:'2026-11-29',convFrom:'2026-11-07',convTo:'2026-11-29',goalIds:['7'],daily:[{cid:1,date:'2026-11-12',cost:110,clicks:50,impr:1000},{cid:1,date:'2026-11-20',cost:150,clicks:40,impr:1000}],conv:[{cid:1,date:'2026-11-12',conv:{7:10}},{cid:1,date:'2026-11-20',conv:{7:8}}]};
const win=(s,from,to)=>historicalDiaryWindow({stats:s,camp,cid:1,from,to,goal:'7'});
test('old completed windows survive later failed refresh',()=>{const a=win(stats,'2026-11-12','2026-11-18');assert.equal(a.complete,true);assert.equal(a.cpa,11);});
test('saved rows survive missing coverage; missing conversions are not zero',()=>{const a=win({daily:stats.daily,conv:stats.conv},'2026-11-12','2026-11-18');assert.equal(a.complete,false);assert.equal(a.cpa,11);const b=win({daily:stats.daily,conv:[]},'2026-11-12','2026-11-18');assert.equal(b.count,null);assert.equal(b.cpa,null);});
test('overlapping changes never imply proven rollback; conditional audience test is targeted',()=>{const x={log:{text:'Группа получила аудиторию «добавили, но не купили»'},metric:'7',near:3,shownBefore:win(stats,'2026-11-12','2026-11-18'),shownAfter:win(stats,'2026-11-20','2026-11-26')};assert.match(diaryAdvice(x,camp,{lib:'7'}),/протестировать её исключение/);assert.equal(diaryAdvice({...x,later:true},camp,{lib:'7'}),null);assert.equal(diaryAdvice({...x,shownBefore:{...x.shownBefore,complete:false}},camp,{lib:'7'}),null);});
test('diary has no redundant navigation or repeated next-step block',()=>{const html=readFileSync(new URL('../direct/js/views/log.js',import.meta.url),'utf8');assert.doesNotMatch(html,/Открыть кампанию|<b>Дальше:/);assert.match(html,/shownBefore/);});

test('rendered diary retains actual before/after figures during a failed refresh',async()=>{
 const prior=globalThis.document;
 globalThis.document={addEventListener(){}};
 let logView;try {({logView}=await import('../direct/js/views/log.js'));} finally {if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
 const app={ctx:()=>({today:'2026-11-30',settings:{direct:{metrika:{counterId:42,goals:[{id:7,name:'Добавление в библиотеку'}]}}},data:{days:[],d_log:[{cid:1,ok:true,at:'2026-11-19T21:40:00Z',text:'Группа получила аудиторию «добавили, но не купили»'}]}}),snap:id=>id==='stats'?stats:{campaigns:[camp]}};
 const html=logView(app).html;assert.match(html,/11,00/);assert.match(html,/18,75/);assert.match(html,/Что делать сейчас/);assert.doesNotMatch(html,/Открыть кампанию/);
});

test('explains exact historical coverage gap',()=>{const a=win({...stats,convMissing:[{cid:1,date:'2026-11-12',goal:'7'}]},'2026-11-12','2026-11-18');assert.equal(a.complete,false);assert.match(a.issue,/отсутствуют значения цели/);assert.equal(a.cpa,null);});
