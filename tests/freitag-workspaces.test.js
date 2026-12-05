import test from "node:test";
import assert from "node:assert/strict";
import {initWorkspaces,switchWorkspace,captureWorkspace,workspaceArchive} from "../ai/workspaces.js";
const fixture=()=>({projects:[{id:"book",name:"Роман"}],chats:[
  {id:"work-chat",projectId:"book",messages:[{role:"user",content:"Глава"}]},
  {id:"life-chat",projectId:null,messages:[{role:"user",content:"Привет"}]}],
  drafts:{"chat:work-chat":"Сцена","chat:life-chat":"Сообщение"},
  activeProjectId:"book",activeChatId:"work-chat",
  settings:{provider:"lachuga",lachugaModel:"claude-opus-5-5",chapterEffort:"high",sceneOutputTokens:32000,workerUrl:"https://private.example",globalInstruction:"Мастер-промпт"}});
test("migration keeps every existing chat, project, draft and common settings",()=>{
  const state=fixture(),before=structuredClone(state);
  assert.equal(initWorkspaces(state),true);
  assert.equal(state.activeWorkspace,"work");
  assert.equal(state.settings.provider,"apimira");
  assert.equal(state.settings.chapterEffort,"high");
  assert.equal(state.activeChatId,"work-chat");
  for(const key of ["projects","chats","drafts"])assert.deepEqual(state[key],before[key]);
  assert.equal(state.settings.workerUrl,before.settings.workerUrl);
  assert.equal(state.settings.globalInstruction,before.settings.globalInstruction);
});
test("model and chapter settings remain independent on return to work",()=>{
  const s=fixture();initWorkspaces(s);
  s.settings.provider="bothub";s.settings.chapterEffort="low";s.settings.sceneOutputTokens=20000;
  switchWorkspace(s,"personal",{chatId:"life-chat"});
  assert.equal(s.activeProjectId,null);
  assert.equal(s.activeChatId,"life-chat");
  assert.equal(s.settings.provider,"lachuga");
  assert.equal(s.settings.lachugaModel,"deepseek-v4.1-flash-1017-abliterated");
  s.settings.lachugaModel="gpt-6.2-astra";s.settings.deepseekFast=true;
  switchWorkspace(s,"work");
  assert.equal(s.activeChatId,"work-chat");
  assert.equal(s.settings.provider,"bothub");
  assert.equal(s.settings.chapterEffort,"low");
  assert.equal(s.settings.sceneOutputTokens,20000);
  switchWorkspace(s,"personal");
  assert.equal(s.activeChatId,"life-chat");
  assert.equal(s.settings.lachugaModel,"gpt-6.2-astra");
  assert.equal(s.settings.deepseekFast,true);
});
test("reopening and archive restoration preserve selected profiles and chats",()=>{
  const s=fixture();initWorkspaces(s);
  switchWorkspace(s,"personal",{chatId:"life-chat"});
  s.settings.lachugaModel="gpt-6-astra";
  const archive=workspaceArchive(s);
  assert.ok(!JSON.stringify(archive).includes("private.example"));
  assert.ok(!JSON.stringify(archive).includes("Мастер-промпт"));
  const restored={...fixture(),...structuredClone(archive)};
  assert.equal(initWorkspaces(restored),false);
  assert.equal(restored.activeWorkspace,"personal");
  assert.equal(restored.activeChatId,"life-chat");
  assert.equal(restored.settings.lachugaModel,"gpt-6-astra");
  switchWorkspace(restored,"work");
  assert.equal(restored.activeChatId,"work-chat");
});
test("work chat cannot leak into personal space, or a stale project selection",()=>{
  const s=fixture();initWorkspaces(s);
  switchWorkspace(s,"personal",{projectId:"book",chatId:"work-chat"});
  assert.equal(s.activeProjectId,null);
  assert.equal(s.activeChatId,null);
  switchWorkspace(s,"work",{projectId:"gone",chatId:"life-chat"});
  assert.equal(s.activeProjectId,"book");
  assert.equal(s.activeChatId,null);
  s.projects=[];s.chats=s.chats.filter(c=>!c.projectId);captureWorkspace(s);
  switchWorkspace(s,"work");
  assert.equal(s.activeProjectId,null);
  assert.equal(s.activeChatId,null);
});
