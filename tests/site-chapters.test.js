import test from 'node:test';
import assert from 'node:assert/strict';
import {chapterBook,chapterQueue,chapterRelease,chapterId,chapterTime,nextChapterDate,
  sealChapter,openChapter,loadDueChapters,lastPublishedChapter} from '../site/house-chapters.js';
import {openChapterQueue} from '../site/admin/chapter-queue.js';

const text=n=>'Глава '+n+'\nПроверочный материал (не рукопись).';
const baseBook={id:'vysotka-01',title:'Роман *с проживанием*',series:'Высотка',frag:'Пролог\nПроверка.\nГлава 1. Начало\nУже доступно.'};
const fields=p=>({book:{stringValue:p.book},ordinal:{integerValue:String(p.ordinal)},publishAt:{timestampValue:p.publishAt},
  approved:{booleanValue:p.approved},key:{stringValue:p.key},iv:{stringValue:p.iv},ciphertext:{stringValue:p.ciphertext},digest:{stringValue:p.digest}});

test('chapter schedule uses date at 17:00 Moscow, including year boundary',()=>{
  assert.equal(chapterTime('2026-12-31'),'2026-12-31T14:00:00.000Z');
  assert.equal(nextChapterDate(chapterTime('2026-12-31')),'2027-01-01');
  assert.throws(()=>chapterTime('2027-02-30'),/chapter-date/);
  assert.throws(()=>chapterId(1),/chapter-number/);
  assert.equal(chapterId(2),'vysotka-01-c0002');
  assert.equal(lastPublishedChapter(baseBook.frag),1);
  assert.equal(lastPublishedChapter('Глава 2\nПропуск'),null);
});

test('each approved chapter is sealed with distinct random key and IV; exact text, date and ordinal are authenticated',async()=>{
  const a=await sealChapter(2,'2026-12-31',text(2)), b=await sealChapter(3,'2027-01-01',text(3));
  assert.notEqual(a.key,b.key);assert.notEqual(a.iv,b.iv);
  assert.ok(!JSON.stringify(a).includes('Проверочный материал'));
  assert.equal(await openChapter(a,2),text(2));
  await assert.rejects(openChapter(a,3));
  await assert.rejects(openChapter({...a,publishAt:chapterTime('2027-01-01')},2));
  await assert.rejects(openChapter({...a,key:b.key},2));
  await assert.rejects(openChapter({...a,approved:false},2));
  await assert.rejects(sealChapter(2,'2026-12-31',text(2)+'\n'+text(3)),/chapter-heading/);
  await assert.rejects(sealChapter(2,'2026-12-31',text(3)),/chapter-heading/);
});

test('reader gets only releases accepted by server; no future fetch beyond first denied slot; existing text unchanged',async()=>{
  const a=await sealChapter(2,'2026-12-31',text(2)),b=await sealChapter(3,'2027-01-01',text(3));
  let serverNow=Date.parse('2026-12-31T13:59:59Z'), calls=[];
  const fake=async(url,opt)=>{
    const id=new URL(url).pathname.split('/').at(-1);calls.push(id);
    assert.equal(opt.cache,'no-store');assert.equal(opt.credentials,'omit');
    const p=[a,b].find(p=>chapterId(p.ordinal)===id),ok=!!p&&Date.parse(p.publishAt)<=serverNow;
    return {ok,json:async()=>({fields:fields(p)})};
  };
  // The mocked server—not a manipulated client date—determines availability.
  assert.equal(await loadDueChapters(baseBook,{visible:true},fake),baseBook);
  assert.deepEqual(calls,[chapterId(2)]);calls=[];
  serverNow=Date.parse('2026-12-31T14:00:00Z');
  let book=await loadDueChapters(baseBook,{visible:true},fake);
  assert.equal(book.frag,baseBook.frag+'\n\n'+text(2));
  assert.deepEqual(calls,[chapterId(2),chapterId(3)]);calls=[];
  serverNow=Date.parse('2027-01-01T14:00:00Z');
  book=await loadDueChapters(baseBook,{visible:true},fake);
  assert.equal(book.frag,baseBook.frag+'\n\n'+text(2)+'\n\n'+text(3));
  assert.equal(baseBook.frag,'Пролог\nПроверка.\nГлава 1. Начало\nУже доступно.');
  calls=[];
  assert.equal(await loadDueChapters(baseBook,{visible:false},fake),baseBook);
  assert.equal(await loadDueChapters({...baseBook,title:'Другая книга'},{visible:true},fake).then(x=>x.frag),baseBook.frag);
  assert.deepEqual(calls,[]);
});

test('owner queue writes two matching sealed records atomically, refuses duplicate/skipped slots and cancellation with successor',async()=>{
  const docs=new Map(), ref=(_,c,id)=>c+'/'+id, snap=id=>({exists:()=>docs.has(id),data:()=>docs.get(id)});
  const F={doc:ref,collection:(_,c)=>c,Timestamp:{fromDate:d=>({toDate:()=>d})},
    getDocsFromServer:async c=>({docs:[...docs.entries()].filter(([id])=>id.startsWith(c+'/')).map(([id])=>snap(id))}),
    runTransaction:async(_,fn)=>{const writes=[];await fn({get:async id=>snap(id),set:(id,data)=>writes.push([id,data]),delete:id=>writes.push([id])});for(const [id,data] of writes)data?docs.set(id,data):docs.delete(id)}};
  const store=openChapterQueue({},F);
  const a=await sealChapter(2,'2026-12-31',text(2)),b=await sealChapter(3,'2027-01-01',text(3));
  await assert.rejects(store.schedule(b),/chapter-conflict/);
  await store.schedule(a);
  const key=chapterId(2);assert.deepEqual(docs.get(chapterQueue+'/'+key),docs.get(chapterRelease+'/'+key));
  assert.ok(!JSON.stringify(docs.get(chapterQueue+'/'+key)).includes('Проверочный материал'));
  await assert.rejects(store.schedule(a),/chapter-conflict/);
  await assert.rejects(store.schedule(await sealChapter(3,'2027-01-02',text(3))),/chapter-conflict/);
  await store.schedule(b);
  assert.deepEqual(await store.list(),[{ordinal:2,publishAt:a.publishAt},{ordinal:3,publishAt:b.publishAt}]);
  await assert.rejects(store.cancel(2),/chapter-conflict/);
  await store.cancel(3);assert.equal((await store.list()).length,1);
  assert.equal(docs.has(chapterRelease+'/'+chapterId(3)),false);
  await store.cancel(2);assert.equal(docs.size,0);
});

test('synthetic and real catalogue routes preserve the verified manuscript exactly, navigation and ordinary book behavior',async()=>{
  const {DEFAULT_CONTENT,renderReader,normalize}=await import('../site/content.js');
  const literal='Глава 2\nПока история пишется, пока история пишется.\n— пишется сейчас';
  const a=await sealChapter(2,'2026-12-31',literal);
  const c={...structuredClone(DEFAULT_CONTENT),houseOn:true};
  const actual={...baseBook,id:'real-book',slug:'roman-s-prozhivaniem',url:'roman-s-prozhivaniem'};
  const visible={...c,books:[...c.books,actual]};
  const fromServer=async url=>{
    const id=new URL(url).pathname.split('/').at(-1);
    return id===chapterId(2)?{ok:true,json:async()=>({fields:fields(a)})}:{ok:false};
  };
  const ready=await loadDueChapters(baseBook,{visible:true},fromServer);
  const catalogReady=await loadDueChapters(actual,{visible:true},fromServer);
  assert.equal(catalogReady.frag,actual.frag+'\n\n'+literal);
  const standalone=renderReader(c,{},'',ready);
  const catalogue=renderReader(visible,{},actual.url,catalogReady,{catalog:true});
  for(const result of [standalone,catalogue]){
    assert.ok(result);
    assert.match(result.main,/<h2>Пролог<\/h2>/);
    assert.match(result.main,/<h2>Глава 1\. Начало<\/h2>/);
    assert.match(result.main,/<h2>Глава 2<\/h2>/);
    assert.doesNotMatch(result.main,/<h2>Глава 3<\/h2>/);
    assert.match(result.main,/пока история пишется\./);
    assert.match(result.main,/пишется сейчас/);
    assert.doesNotMatch(result.main,/пока я ее пишу\.|пишу сейчас/);
  }
  assert.match(standalone.main,/aria-label="В Высотку" href="\.\/\?vysotka"/);
  assert.match(standalone.main,/Вернуться в Высотку/);
  assert.match(catalogue.main,/aria-label="К книге" href="\.\/\?kniga=roman-s-prozhivaniem"/);
  assert.match(catalogue.main,/Вернуться к книге/);
  const ordinary={...actual,id:'other',slug:'other-book',url:'other-book',series:'Другой цикл',title:'Другая книга',frag:literal};
  const mixed={...visible,books:[...visible.books,ordinary]};
  const regular=renderReader(mixed,{},ordinary.url);
  assert.match(regular.main,/Ознакомительный фрагмент/);
  assert.match(regular.main,/пока я ее пишу\./); // Existing legacy normalization remains unchanged for ordinary books.
  assert.deepEqual(renderReader(mixed,{},ordinary.url,catalogReady,{catalog:true}),regular);
  assert.equal(normalize(visible).books.find(b=>b.id===actual.id).frag,actual.frag);
});

test('author view sets first next release date and daily continuation without displaying keys or text',async()=>{
  const {chapterControls}=await import('../site/admin/chapter-queue.js');
  const empty=chapterControls({ready:true,chapterState:{rows:[]}},true);
  assert.match(empty,/Глава 2 · дата выпуска \(17:00 МСК\)/);
  assert.match(empty,/value="2026-12-31"/);
  assert.match(empty,/Утвердить и поставить на таймер/);
  const next=chapterControls({ready:true,chapterState:{rows:[{ordinal:2,publishAt:chapterTime('2026-12-31')}]}},true);
  assert.match(next,/Глава 3 · дата выпуска/);
  assert.match(next,/value="2027-01-01"/);
  assert.match(next,/31\.12\.2026 · 17:00 МСК/);
  const denied=chapterControls({ready:true,chapterState:{error:true}},true);
  assert.match(denied,/таймер отключен/);
  assert.match(denied,/data-act="chapterSchedule"[^>]* disabled/);
  assert.doesNotMatch(next,/ciphertext|digest|base64|ключ/);
});
