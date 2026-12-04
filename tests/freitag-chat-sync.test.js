import test from "node:test";
import assert from "node:assert/strict";
import {reconcileChats} from "../ai/chat-sync-merge.js";

const chat=(id,lines=[],extra={})=>({id,title:"Диалог",projectId:null,messages:lines.map(content=>({role:"user",content})),...extra});
test("first sync preserves unique chats from phone and desktop",async()=>{
  const phone=chat("phone",["Личный чат"]),desktop=chat("desktop",["Глава"],{projectId:"book"});
  const result=await reconcileChats({local:[phone],remote:[desktop]});
  assert.deepEqual(result.chats,[phone,desktop]);
  assert.deepEqual(result.conflicts,[]);
});
test("one-sided change does not create duplicates",async()=>{
  const base=chat("a",["Начало"]),edited=chat("a",["Начало","Продолжение"]);
  for(const [local,remote] of [[[edited],[base]],[[base],[edited]]]){
    assert.deepEqual(await reconcileChats({base:[base],local,remote}),{chats:[edited],conflicts:[]});
  }
});
test("simultaneous divergent changes preserve both complete versions",async()=>{
  const base=chat("a",["Начало"]),phone=chat("a",["Начало","Телефон"]),desktop=chat("a",["Начало","Компьютер"]);
  const result=await reconcileChats({base:[base],local:[phone],remote:[desktop]});
  assert.equal(result.chats.length,2);
  assert.deepEqual(result.chats[0],desktop);
  const copy=result.chats[1];
  assert.deepEqual(copy.messages,phone.messages);
  assert.equal(copy.syncConflictOf,"a");
  assert.match(copy.id,/^sync-conflict-[a-f0-9]{64}$/);
  assert.equal((await reconcileChats({base:[base],local:[phone],remote:[desktop]})).chats[1].id,copy.id);
  const again=await reconcileChats({base:result.chats,local:result.chats,remote:result.chats});
  assert.equal(again.chats.length,2);
  assert.deepEqual(again.conflicts,[]);
});
test("initial divergence without a common base is not resolved by timestamps",async()=>{
  const newer=chat("a",["Новое"],{updated:"2026-12-04"}),older=chat("a",["Старое"],{updated:"2026-12-03"});
  const result=await reconcileChats({local:[newer],remote:[older]});
  assert.equal(result.chats.length,2);
  assert.ok(result.chats.some(c=>c.messages[0].content==="Новое"));
});
test("missing records are not deletions; long messages are not truncated",async()=>{
  const long=chat("a",["текст".repeat(300000)]);
  assert.deepEqual((await reconcileChats({base:[long],local:[],remote:[long]})).chats,[long]);
});
test("identical chats with different key order do not duplicate",async()=>{
  const a=chat("a",["текст"]);
  assert.deepEqual((await reconcileChats({local:[a],remote:[{messages:a.messages,title:a.title,projectId:null,id:"a"}]})).conflicts,[]);
});
test("malformed snapshots fail safely",async()=>{
  await assert.rejects(reconcileChats({local:[chat("a"),chat("a")]}),/ID/);
  await assert.rejects(reconcileChats({remote:[{id:"a"}]}),/ID/);
});
