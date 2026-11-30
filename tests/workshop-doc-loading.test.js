import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Чтение главы ограничено по времени, включая загрузку тела ответа', async (t) => {
  globalThis.location = { hostname: 'example.invalid' };
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'test', exp: Date.now() + 30000 }) };
  t.after(() => { delete globalThis.location; delete globalThis.localStorage; });
  const drive = await import('../writer/js/drive.js');
  const fetch = t.mock.method(globalThis, 'fetch', async (_, { signal }) => ({
    ok: true, json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
  }));
  await assert.rejects(drive.getDoc('test', { timeout: 15 }), /не ответили вовремя/);
  fetch.mock.mockImplementation(async () => Response.json({ documentId: 'test' }));
  assert.equal((await drive.getDoc('test')).documentId, 'test');
});


test('Редактор запрашивает сокращённый документ, повторяет чтение после тайм-аута и не повторяет 403', async (t) => {
  globalThis.location = { hostname: 'example.invalid' };
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'test', exp: Date.now() + 30000 }) };
  t.after(() => { delete globalThis.location; delete globalThis.localStorage; });
  const drive = await import('../writer/js/drive.js');
  const doc = { documentId: 'test', tabs: [{ tabProperties: { tabId: '18', title: 'Глава 18' }, documentTab: { body: { content: [] }, namedStyles: {} } }] };
  let calls = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    const fields = new URL(url).searchParams.get('fields');
    assert.match(fields, /^documentId,title,revisionId,tabs\(/);
    assert.match(fields, /textRun\(content,textStyle\(bold,italic,underline,strikethrough,weightedFontFamily,fontSize,foregroundColor\)\)/);
    assert.match(fields, /namedStyles\(styles\(/);
    if (++calls === 1) return { ok: true, json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) };
    return Response.json(doc);
  });
  assert.deepEqual(await drive.getChapterDoc('test', { timeout: 15, retryTimeout: 100 }), doc);
  assert.equal(calls, 2);
  fetch.mock.mockImplementation(async () => { calls++; return Response.json({ error: { message: 'Forbidden' } }, { status: 403 }); });
  await assert.rejects(drive.getChapterDoc('test'), /403/);
  assert.equal(calls, 3);
});


import { syncQueue, assertReadableDoc, sameSnapshot } from '../writer/js/chapter-sync.js';
test('Зависшая история не блокирует новое чтение глав; дубли объединяются', async () => {
  const chapters=syncQueue(), history=syncQueue(); let finish;
  const h=history.run('book',()=>new Promise(r=>{finish=r}));
  const first=chapters.run('book',async()=>18); const duplicate=chapters.run('book',async()=>99);
  assert.equal(first,duplicate);assert.equal(await first,18);
  assert.equal(await chapters.run('book',async()=>19,{force:true}),19);
  assert.equal(history.has('book'),true);finish();await h;
});
test('Неполный ответ не заменяет список глав; старая история не перезаписывает новый снимок',()=>{
  assert.throws(()=>assertReadableDoc({documentId:'x',tabs:[{tabProperties:{tabId:'19'}}]}),/неполный/);
  const doc={documentId:'x',tabs:[{tabProperties:{tabId:'19'},documentTab:{body:{content:[]}}}]};assert.equal(assertReadableDoc(doc),doc);
  const before={fileId:'x',modifiedTime:'1',countedAt:'2'};
  assert.equal(sameSnapshot({...before},before),true);assert.equal(sameSnapshot({...before,countedAt:'3'},before),false);
});


test('Редактор и синхронизация используют один запрос, 429 повторяется, после завершения чтение свежее', async (t) => {
  globalThis.location = { hostname: 'example.invalid' };
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'test', exp: Date.now() + 30000 }) };
  t.after(() => { delete globalThis.location; delete globalThis.localStorage; });
  const drive = await import('../writer/js/drive.js');
  const doc = { documentId: 'shared', tabs: [{tabProperties:{tabId:'19'},documentTab:{body:{content:[]}}}] };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return Response.json({ error: { message: 'Rate limited' } }, { status: 429 });
    return Response.json(doc);
  });
  const [a, b] = await Promise.all([drive.getChapterDoc('shared'), drive.getChapterDoc('shared')]);
  assert.deepEqual(a, doc);
  assert.deepEqual(b, doc);
  assert.equal(calls, 2);
  await drive.getChapterDoc('shared');
  assert.equal(calls, 3);
});


test('Тайм-аут завершает чтение даже если транспорт не реагирует на AbortSignal', async (t) => {
  globalThis.location = {hostname:'example.invalid'};
  globalThis.localStorage = {getItem:()=>JSON.stringify({access_token:'test',exp:Date.now()+30000})};
  t.after(()=>{delete globalThis.location;delete globalThis.localStorage;});
  const drive = await import('../writer/js/drive.js');
  t.mock.method(globalThis,'fetch',async()=>new Promise(()=>{}));
  await assert.rejects(drive.getDoc('never',{timeout:10}),/не ответили вовремя/);
});
