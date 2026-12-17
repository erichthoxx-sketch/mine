import test from 'node:test';
import assert from 'node:assert/strict';
import { validHouseNote, loadHousePublic } from '../site/house-notes.js';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

test('записки: проверяем время публикации и очищаем дату у черновика', () => {
  assert.deepEqual(validHouseNote({title:' Кот ',text:'В доме',status:'draft',publishAt:'2099-01-01T00:00:00Z'}),
    {title:'Кот',text:'В доме',status:'draft',publishAt:null});
  const now=Date.parse('2026-12-17T15:00:00Z');
  assert.throws(()=>validHouseNote({title:'Кот',text:'В доме',status:'published',publishAt:'2026-12-18T00:00:00Z'},now),/invalid-date/);
  assert.throws(()=>validHouseNote({title:'Кот',text:'В доме',status:'scheduled',publishAt:'2026-12-17T12:00:00Z'},now),/invalid-date/);
  assert.equal(validHouseNote({title:'Кот',text:'В доме',status:'scheduled',publishAt:'2026-12-18T08:00:00+03:00'},now).publishAt,'2026-12-18T05:00:00.000Z');
});
test('записки: сбой правил, старые данные и будущее время не открывают записку',async()=>{
  let calls=0;
  const closed=await loadHousePublic('x','y',async()=>{calls++;return new Response(JSON.stringify({fields:{visible:{stringValue:'true'}}}));});
  assert.equal(calls,1);assert.deepEqual(closed,{visible:false,announcement:'',notes:[]});
  calls=0;
  const config={fields:{visible:{booleanValue:true},announcement:{stringValue:'Дом'}}};
  const blocked=await loadHousePublic('x','y',async()=>++calls===1?new Response(JSON.stringify(config)):new Response('',{status:403}));
  assert.equal(blocked.visible,false);
  const doc=(id,time)=>({document:{name:'site_house_public_notes/'+id,fields:{title:{stringValue:'Кот'},text:{stringValue:'В доме'},publishAt:{timestampValue:time}}}});
  calls=0;
  const open=await loadHousePublic('x','y',async(url,opts)=>{
    if(++calls===1)return new Response(JSON.stringify(config));
    const q=JSON.parse(opts.body).structuredQuery;
    assert.equal(q.from[0].collectionId,'site_house_public_notes');
    assert.equal(q.where.fieldFilter.op,'LESS_THAN_OR_EQUAL');
    return new Response(JSON.stringify([doc('past','2026-01-01T00:00:00.000Z'),doc('future','2099-01-01T00:00:00.000Z')]));
  });
  assert.equal(open.visible,true);assert.deepEqual(open.notes.map(x=>x.id),['past']);
});
test('почта: подтверждение и отписка работают только в отдельном списке записок',async()=>{
  const old=globalThis.fetch, env={...process.env};
  Object.assign(process.env,{BUCKET:'fake',FROM:'fake@example.test',SELF:'https://service.example.test',ADMIN_KEY:'test-key',SITE:'https://lanafreitag.ru/'});
  const stored=new Map([['subs.json',{list:[{email:'reader@example.test',status:'ok',token:'general'}]}]]), sent=[];
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(url);
    if(u.hostname==='storage.yandexcloud.net'){
      const k=u.pathname.split('/').at(-1);
      if(opts.method==='PUT'){stored.set(k,JSON.parse(opts.body));return new Response('{}');}
      return stored.has(k)?new Response(JSON.stringify(stored.get(k))):new Response('',{status:404});
    }
    if(u.hostname==='postbox.cloud.yandex.net'){sent.push(JSON.parse(opts.body));return new Response('{}');}
    throw Error('unexpected request');
  };
  try{
    const {handler}=require('../mail/mail-function.cjs');
    const run=(a,t,method='GET',body={})=>handler({httpMethod:method,headers:{Origin:'https://lanafreitag.ru'},queryStringParameters:{a,t},body:JSON.stringify(body)},{});
    assert.deepEqual(JSON.parse((await run('capabilities')).body),{houseNotes:true});
    assert.equal((await run('house-sub',null,'POST',{email:'reader@example.test',ok:true})).statusCode,200);
    assert.equal((await run('house-sub',null,'POST',{email:'reader@example.test',ok:true})).statusCode,200);
    assert.equal(sent.length,1);assert.match(sent[0].Content.Simple.Body.Text.Data,/house-confirm/);
    const token=stored.get('house-subs.json').list[0].token;
    assert.equal((await run('confirm',token)).statusCode,302);
    assert.equal(stored.get('house-subs.json').list[0].status,'pending');
    assert.equal((await run('house-confirm',token)).statusCode,200);
    assert.equal(stored.get('house-subs.json').list[0].status,'ok');
    assert.equal((await run('house-unsub',token,'POST')).statusCode,200);
    assert.equal(stored.get('house-subs.json').list[0].status,'unsub');
    assert.deepEqual(stored.get('subs.json'),{list:[{email:'reader@example.test',status:'ok',token:'general'}]});
    assert.equal(JSON.parse((await run('admin',null,'POST',{op:'houseStatus',key:'test-key'})).body).deliveryReady,false);
  }finally{
    globalThis.fetch=old;
    for(const k of ['BUCKET','FROM','SELF','ADMIN_KEY','SITE']){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}
  }
});
