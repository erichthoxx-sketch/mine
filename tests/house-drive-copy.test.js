import { test } from 'node:test';
import assert from 'node:assert/strict';

test('a later Workshop session only refreshes existing private note copies',async()=>{
  globalThis.location={hostname:'workshop.example'};
  const values=new Map([['gdrive.token',JSON.stringify({access_token:'local-fixture',exp:Date.now()+1e6})]]);
  globalThis.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const {saveHouseArchiveCopy}=await import('../writer/js/drive.js');
  const recent='2026-12-18T15:00:00.000Z';
  let folder=false, file=null, shared=false, requests=[];
  globalThis.fetch=async (url, opts={})=>{
    const u=new URL(url), query=u.searchParams.get('q')||'';
    const method=opts.method||'GET';
    if(method!=='GET')requests.push([method,u.pathname]);
    let response;
    if(u.pathname.endsWith('/permissions'))response={permissions:[{type:'user',role:'owner'},...(shared?[{type:'anyone',role:'reader'}]:[])]};
    else if(query.includes('houseNoteId'))response={files:file?[file]:[]};
    else if(query.includes('Записки Высотки'))response={files:folder?[{id:'private_notes'}]:[]};
    else if(method==='POST'||method==='PATCH'){
      const data=await opts.body.text();
      assert.match(data,/Пример без личных данных/);
      assert.match(data,/houseNoteRevision/);
      file={id:'known_file',mimeType:'text/html',parents:['private_notes'],appProperties:{houseNoteRevision:recent}};
      response=file;
    }else throw Error('Unexpected mocked call: '+method+' '+u.pathname);
    return new Response(JSON.stringify(response));
  };
  const n={id:'book-note-1',title:'Пример',html:'<p>Пример без личных данных</p>',rootId:'books',noteRevision:recent};
  assert.equal(await saveHouseArchiveCopy({...n,updateOnly:true}),null);
  folder=true;
  assert.equal(await saveHouseArchiveCopy({...n,updateOnly:true}),null);
  assert.deepEqual(requests,[]);
  assert.equal((await saveHouseArchiveCopy(n)).id,'known_file');
  assert.equal((await saveHouseArchiveCopy({...n,updateOnly:true})).id,'known_file');
  assert.deepEqual(requests.map(([m])=>m),['POST','PATCH']);
  await assert.rejects(saveHouseArchiveCopy({...n,noteRevision:'2026-12-18T14:00:00.000Z',updateOnly:true}),/более свежая/);
  shared=true;
  await assert.rejects(saveHouseArchiveCopy({...n,updateOnly:true}),/доступны не только владелице/);
  assert.equal(requests.length,2);
});
