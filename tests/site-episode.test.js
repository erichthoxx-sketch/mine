import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { episodeStore } from '../site/admin/episode-control.js';
import { release } from '../site/episode-version.js';
import { openHouseStore } from '../site/house-notes.js';

test('В закрытом выпуске на хосте только два запечатанных файла той же версии',()=>{
  for(const name of ['data','art']){
    const file=readFileSync(new URL('../site/episode-'+name+'.js',import.meta.url),'utf8').trim();
    assert.ok(file.startsWith('//'));
    const bytes=Buffer.from(file.slice(2),'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),release.hashes[name]);
  }
});
test('Привязка только в личной области. Скрытие отзывает выдачу, повторное открытие Дома ее не возобновляет', async()=>{
  const docs=new Map();
  const snap=id=>({exists:()=>docs.has(id),data:()=>docs.get(id)});
  const F={doc:(_, ...parts)=>parts.join('/'),collection:(_,name)=>name,
    getDocFromServer:async id=>snap(id),serverTimestamp:()=>null,
    runTransaction:(_,apply)=>apply({get:async id=>snap(id),set:(id,data)=>docs.set(id,data),delete:id=>docs.delete(id)})};
  const store=episodeStore({},F,{currentUser:{uid:'demo'}}),house=openHouseStore({},F);
  const fixture={edition:release.edition,key:Buffer.alloc(32).toString('base64')};
  await store.install(fixture);
  assert.deepEqual([...docs.keys()],['users/demo/site_episodes/episode01']);
  await assert.rejects(store.toggle(true),/conflict/);
  await house.saveSettings({visible:true});
  assert.equal((await store.read()).live,false);
  await store.toggle(true);
  await assert.rejects(store.install(fixture),/conflict/);
  assert.equal((await store.read()).live,true);
  await store.toggle(false);
  assert.equal(docs.has('site/episode01'),false);
  await store.toggle(true);
  await house.saveSettings({visible:false});
  assert.equal(docs.has('site/episode01'),false);
  await house.saveSettings({visible:true});
  assert.deepEqual(await store.read(),{live:false,data:fixture});
  assert.equal(docs.has('site/main'),false);
});
