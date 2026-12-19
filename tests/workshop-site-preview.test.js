import { test } from 'node:test';
import assert from 'node:assert/strict';
test('site book links survive a rename and never pick a duplicate title', async () => {
  const { matchSiteBook } = await import('../js/sitepub.js');
  const books = [{ id:'wolf', title:'Новое имя' }, { id:'snow', title:'Старое имя' }];
  assert.equal(matchSiteBook(books,{id:'wolf',title:'Старое имя'}).id,'wolf');
  assert.equal(matchSiteBook(books,{id:'missing',title:'Старое имя'}),null);
  assert.equal(matchSiteBook([...books,{id:'third',title:'Старое имя'}],{title:'Старое имя'}),null);
  assert.equal(matchSiteBook(books,{title:'Старое имя'}).id,'snow');
});
test('publish checks preview state and reuses Firestore version before writing', async () => {
  const { patchSiteBook } = await import('../js/sitepub.js');
  const savedFetch=globalThis.fetch;
  try {
    let calls=[];
    globalThis.fetch=async (url,options)=>{
      calls.push({url,options});
      return new Response(JSON.stringify({updateTime:'2026-12-19T18:00:00.001Z',fields:{json:{stringValue: JSON.stringify({books:[{id:'one',title:'Книга',ann:'Текст с сайта'},{id:'two',title:'Книга',ann:'Другая'}]})}}}));
    };
    await assert.rejects(patchSiteBook('Книга',{ann:'Новое'},'test-fixture',{id:'one',before:{ann:'Старый снимок'}}),/изменились/);
    assert.equal(calls.length,1);
    calls=[];
    await patchSiteBook('Старое название',{ann:'Новое'},'test-fixture',{id:'one',before:{ann:'Текст с сайта'}});
    assert.equal(calls.length,2);
    assert.equal(new URL(calls[1].url).searchParams.get('currentDocument.updateTime'),'2026-12-19T18:00:00.001Z');
    assert.deepEqual(JSON.parse(JSON.parse(calls[1].options.body).fields.json.stringValue).books.map(b=>b.ann),['Новое','Другая']);
  } finally { globalThis.fetch=savedFetch; }
});
