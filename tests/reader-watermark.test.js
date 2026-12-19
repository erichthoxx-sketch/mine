import test from 'node:test';
import assert from 'node:assert/strict';
import { createReaderDelivery } from '../server/reader-watermark.mjs';
import { newVendorZip } from '../server/reader-epub.mjs';

function fixture() {
  const tuples=new Map(), codes=new Set(), calls={authorize:0,mark:0,chapter:0};
  const access=new Map([['p1','grant-1'],['p2','grant-2']]);
  const deliver=createReaderDelivery({
    authorize:async ({principal,editionId,chapterId,format})=>{
      calls.authorize++;
      const grantId=access.get(principal?.opaque);
      return grantId && ['e1','e2'].includes(editionId) && chapterId==='c1' && (format==='reader'||principal.canDownload===true)
        ? {grantId,editionId}:null;
    },
    reserveMark:async ({grantId,editionId,candidateCode})=>{
      calls.mark++;
      const key=JSON.stringify([grantId,editionId]);
      if (tuples.has(key)) return tuples.get(key);
      if (codes.has(candidateCode)) return null;
      codes.add(candidateCode);tuples.set(key,candidateCode);return candidateCode;
    },
    loadChapter:async ({editionId,chapterId})=>{
      calls.chapter++;
      return {id:chapterId,editionId,title:'Тест <заголовок>',body:'Фраза — с тире.\n«Цитата».\nТег <script>.'};
    },
  });
  const principal={opaque:'p1',canDownload:true,email:'never-disclose@example.test'};
  const request={editionId:'e1',chapterId:'c1',principal};
  return {deliver,access,calls,request};
}
const code = r => r.body.match(/LF-(?:[0-9A-F]{4}-){4}[0-9A-F]{4}/)?.[0];

test('authorization precedes any private text retrieval or issuance; read permission cannot download', async()=>{
  const {deliver,calls,request}=fixture();
  await assert.rejects(deliver({...request,principal:{opaque:'stranger'}}),{code:'READER_ACCESS_DENIED'});
  await assert.rejects(deliver({...request,format:'txt',principal:{opaque:'p1'}}),{code:'READER_ACCESS_DENIED'});
  assert.deepEqual(calls,{authorize:2,mark:0,chapter:0});
});
test('both delivery modes repeat the same mark for the same grant and edition, including parallel issue', async()=>{
  const {deliver,request}=fixture();
  const [reading,download]=await Promise.all([deliver(request),deliver({...request,format:'txt'})]);
  assert.match(code(reading),/^LF-/);
  assert.equal(code(reading),code(download));
  assert.equal(reading.headers['Cache-Control'],'private, no-store');
  assert.equal(download.headers['Cache-Control'],'private, no-store');
  assert.match(download.headers['Content-Disposition'],/attachment/);
  assert.match(download.body,/Фраза — с тире\.\n«Цитата»\.\nТег <script>\./);
  assert.doesNotMatch(reading.body+download.body,/never-disclose|grant-1|opaque/);
});
test('chapter prose is escaped and the selectable quote source has no mark', async()=>{
  const {deliver,request}=fixture();
  const {body}=await deliver(request);
  assert.doesNotMatch(body,/<script>/);
  assert.match(body,/&lt;script&gt;/);
  const prose=body.match(/data-quote-source>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(prose);
  assert.doesNotMatch(prose,/Код экземпляра|LF-/);
  assert.match(body,/<footer class="licensed-mark"><small>Код экземпляра:/);
});
test('a different edition or grant obtains a different code and authorization is checked again after revocation',async()=>{
  const {deliver,request,access}=fixture();
  const original=code(await deliver(request));
  assert.notEqual(code(await deliver({...request,editionId:'e2'})),original);
  assert.notEqual(code(await deliver({...request,principal:{opaque:'p2'}})),original);
  access.delete('p1');
  await assert.rejects(deliver(request),{code:'READER_ACCESS_DENIED'});
});
test('wrong content edition or exhausted storage collision blocks delivery instead of returning unmarked text', async()=>{
  const request={principal:{opaque:'p1'},editionId:'e1',chapterId:'c1'};
  const authorize=()=>({grantId:'g1',editionId:'e1'});
  let writes=0;
  let deliver=createReaderDelivery({authorize,reserveMark:()=>{writes++;return null},loadChapter:()=>({id:'c1',editionId:'e2',title:'Тест',body:'Оригинал'})});
  await assert.rejects(deliver(request),/unavailable/);
  assert.equal(writes,0);
  deliver=createReaderDelivery({authorize,reserveMark:()=>{writes++;return null},loadChapter:()=>({id:'c1',editionId:'e1',title:'Тест',body:'Оригинал'})});
  await assert.rejects(deliver(request),/could not be issued/);
  assert.equal(writes,3);
});

const sampleBook={
  complete:true,editionId:'e1',title:'Тестовая книга & EPUB',language:'ru',
  modifiedAt:'2026-12-19T13:00:00Z',chapterIds:['c1','c2'],
  chapters:[
    {editionId:'e1',id:'c1',title:'Первое окно',body:'Оригинальная строка.\n«Цитата».\r\nСимвол < & >. Образ 🐈.'},
    {editionId:'e1',id:'c2',title:'Второе окно',body:'Вторая глава.'},
  ],
};
function epubFixture(book=sampleBook) {
  const tuples=new Map();
  let loads=0,issues=0;
  const deliver=createReaderDelivery({
    authorize:({principal,editionId,chapterId,format})=>principal?.active && editionId==='e1' && (
      format==='epub' ? chapterId===null && {grantId:principal.key,editionId,fullEditionDownload:principal.full===true}
      : {grantId:principal.key,editionId}
    ),
    reserveMark:({grantId,editionId,candidateCode})=>{
      issues++;
      const key=JSON.stringify([grantId,editionId]);
      if(!tuples.has(key)) tuples.set(key,candidateCode);
      return tuples.get(key);
    },
    loadChapter:()=>sampleBook.chapters[0],
    loadEdition:()=>{loads++;return book;},
  });
  return {deliver,metrics:()=>({loads,issues})};
}
const full={editionId:'e1',format:'epub',principal:{active:true,key:'private-grant',full:true,email:'hidden@example.test'}};

test('full EPUB needs explicit whole-edition permission and cannot accept a chapter parameter',async()=>{
  const {deliver,metrics}=epubFixture();
  await assert.rejects(deliver({...full,principal:{active:true,key:'only-read'}}),{code:'READER_ACCESS_DENIED'});
  await assert.rejects(deliver({...full,chapterId:'c1'}),{code:'READER_ACCESS_DENIED'});
  assert.deepEqual(metrics(),{loads:0,issues:0});
  for(const book of [{...sampleBook,complete:false},{...sampleBook,chapters:[sampleBook.chapters[0]]},{...sampleBook,chapters:[...sampleBook.chapters].reverse()},{...sampleBook,editionId:'e2'}]){
    const f=epubFixture(book);
    await assert.rejects(f.deliver(full),/authorized edition|authorized chapter/i);
    assert.deepEqual(f.metrics(),{loads:1,issues:0});
  }
});
test('real vendored JSZip EPUB preserves all chapters and has one separate colophon plus distinct metadata',async()=>{
  const {deliver}=epubFixture();
  const response=await deliver(full);
  assert.equal(response.headers['Cache-Control'],'private, no-store');
  assert.equal(response.headers['Content-Type'],'application/epub+zip');
  assert.equal(response.headers['Content-Disposition'],'attachment; filename="lana-book.epub"');
  const bytes=Buffer.from(response.body);
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt16LE(6)&8,0,'local file sizes must be present in the header');
  assert.equal(bytes.readUInt16LE(8),0,'EPUB mimetype must be stored, not compressed');
  assert.equal(bytes.readUInt16LE(28),0,'EPUB mimetype has no local extra field');
  const firstName=bytes.subarray(30,30+bytes.readUInt16LE(26));
  assert.equal(firstName.toString(),'mimetype');
  assert.equal(bytes.subarray(30+firstName.length,30+firstName.length+bytes.readUInt32LE(18)).toString(),'application/epub+zip');

  const zip=await (await newVendorZip()).loadAsync(bytes,{checkCRC32:true});
  const read=p=>zip.file(p).async('string');
  assert.equal(Object.keys(zip.files).length,7);
  const pkg=await read('EPUB/package.opf');
  const colophon=await read('EPUB/colophon.xhtml');
  const body1=await read('EPUB/chapter-1.xhtml'), body2=await read('EPUB/chapter-2.xhtml');
  assert.match(await read('META-INF/container.xml'),/rootfile full-path="EPUB\/package\.opf"/);
  assert.match(await read('EPUB/nav.xhtml'),/epub:type="toc".*chapter-1\.xhtml.*chapter-2\.xhtml.*colophon\.xhtml/);
  assert.match(pkg,/<dc:identifier id="pub-id">urn:lanafreitag:edition:e1<\/dc:identifier>/);
  assert.match(pkg,/properties="nav"/);
  assert.match(pkg,/itemref idref="chapter-1".*itemref idref="chapter-2".*itemref idref="colophon"/);
  assert.ok(body1.includes('Оригинальная строка.\n«Цитата».&#13;\nСимвол &lt; &amp; &gt;. Образ 🐈.'));
  assert.match(body2,/Вторая глава\./);
  assert.doesNotMatch(body1+body2,/LF-|Код экземпляра/);
  const mark=pkg.match(/property="lf:instance-code">(LF-[0-9A-F-]+)</)?.[1];
  assert.ok(mark && colophon.includes(mark));
  assert.doesNotMatch(pkg+colophon+body1+body2,/private-grant|hidden@example/);
  assert.equal(mark,code(await deliver({...full,format:'reader',chapterId:'c1'})));
  const other=await deliver({...full,principal:{...full.principal,key:'another-grant'}});
  const otherPkg=await (await (await newVendorZip()).loadAsync(other.body)).file('EPUB/package.opf').async('string');
  assert.match(otherPkg,/<dc:identifier id="pub-id">urn:lanafreitag:edition:e1<\/dc:identifier>/);
  assert.ok(!otherPkg.includes(mark));
});

