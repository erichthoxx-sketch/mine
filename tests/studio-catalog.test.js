import test from 'node:test';
import assert from 'node:assert/strict';
import {bookCycle,studioCycles,filteredBooks,chapterNumber,studioProgress,chooseFocus} from '../writer/js/studio-catalog.js';
import {charsFromDocsJson,manuscriptBodyChars,bookSchedule} from '../writer/js/wcalc.js';
test('cycle defaults are reversible, explicit no-cycle stays no-cycle; multiple works filter',()=>{
  const books=[{id:'a',title:'Роман с проживанием',status:'progress',modifiedTime:'2026-12-22'},{id:'b',title:'Развод для чёрной вдовы',status:'progress',studioCycleId:'',modifiedTime:'2026-12-21'},{id:'c',title:'Альпийский развод. Он оставил меня умирать',status:'done'}];
  assert.equal(bookCycle(books[0]),'vysotka');assert.equal(bookCycle(books[1]),'');assert.equal(bookCycle(books[2]),'crime');
  assert.deepEqual(filteredBooks(books,{cycle:'none'},{}).map(b=>b.id),['b']);
  assert.equal(chooseFocus(books,'b','a').id,'b');assert.equal(chooseFocus(books,'c','b').id,'b');
  assert.equal(studioCycles({studioCycles:[{id:'x',name:'Новый цикл'}]}).length,3);
});
test('prologue, epilogue, author note and title-only tabs do not inflate numbered progress',()=>{
  const b={planChapters:10,tabs:[{title:'Пролог',chars:100,bodyChars:90},{title:'Глава 1',chars:30,bodyChars:20},{title:'Глава 2',chars:15,bodyChars:10},{title:'Глава 3',chars:7,bodyChars:0},{title:'Эпилог',chars:10,bodyChars:5},{title:'От автора',chars:70,bodyChars:70},{title:'Промт',chars:700,bodyChars:700,counted:false}]};
  const p=studioProgress(b);assert.equal(p.written,2);assert.equal(p.body,125);assert.equal(p.plan,10);
  assert.equal(chapterNumber('Глава 12. Название'),12);assert.equal(chapterNumber('Глава 12.1'),null);
  const s=bookSchedule(b,'2026-12-22');assert.equal(s.written,2);assert.equal(s.finishAuto,null);
});
test('body count excludes only matched title, preserving other prose and historical totals',()=>{
  assert.equal(manuscriptBodyChars('Глава 2','# Глава 2 Встречное движение\nТекст.\n'),6);
  assert.equal(manuscriptBodyChars('Глава 2','Глава 2. Название\nТекст.\n'),6);
  assert.equal(manuscriptBodyChars('Глава 2','Глава 2 рассказывает о событиях\nТекст.\n'),37);
  const para=t=>({paragraph:{elements:[{textRun:{content:t}}]}});
  const r=charsFromDocsJson({tabs:[{tabProperties:{title:'Глава 1'},documentTab:{body:{content:[para('Глава 1\n'),para('Текст.\n')]}}}]});
  assert.equal(r.total,13);assert.equal(r.tabs[0].bodyChars,6);
});
test('clicking an unwritten chapter keeps numbered tabs in order',async()=>{
  const {chapterTabPlacement}=await import('../writer/js/docedit.js');
  const doc={tabs:[{tabProperties:{tabId:'p',title:'Пролог'}},{tabProperties:{tabId:'1',title:'Глава 1'}},{tabProperties:{tabId:'5',title:'Глава 5'}},{tabProperties:{tabId:'e',title:'Эпилог'}}]};
  assert.deepEqual(chapterTabPlacement(doc,'Глава 3'),{title:'Глава 3',index:2});
});
