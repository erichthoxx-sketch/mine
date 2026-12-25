// Independent model profiles. Chat/project identifiers are never rewritten.
import {DEFAULT_CHAPTER_LIMIT,CHAPTER_LIMITS,DEFAULT_CHAPTER_EFFORT,CHAPTER_EFFORTS} from "./chapter-limits.js";
export const WORKSPACE_NAMES=Object.freeze({work:"Работа",personal:"Личное"});
const names=Object.keys(WORKSPACE_NAMES);
const providers=["ollama","bothub","apimira","modelproxy","lachuga"];
const fields=["provider","model","bothubModel","lachugaModel","sceneOutputTokens","chapterEffort","context","deepseekFast"];
export function workspaceProfile(value={},space="work"){
  const source=value&&typeof value==="object"?value:{};
  const defaults={provider:space==="work"?"apimira":"lachuga",model:"qwen3:4b-instruct",
    bothubModel:"claude-opus-5.5",lachugaModel:space==="work"?"claude-opus-5-5":"deepseek-v4.1-flash-1017-abliterated",
    sceneOutputTokens:DEFAULT_CHAPTER_LIMIT,chapterEffort:DEFAULT_CHAPTER_EFFORT,context:4096,deepseekFast:false};
  for(const key of fields)if(typeof source[key]===typeof defaults[key])defaults[key]=source[key];
  if(!providers.includes(defaults.provider))defaults.provider=space==="work"?"apimira":"lachuga";
  if(!CHAPTER_LIMITS.includes(defaults.sceneOutputTokens))defaults.sceneOutputTokens=DEFAULT_CHAPTER_LIMIT;
  if(!CHAPTER_EFFORTS.includes(defaults.chapterEffort))defaults.chapterEffort=DEFAULT_CHAPTER_EFFORT;
  return defaults;
}
function selection(state,space,value={}){
  const found=state.chats.find(c=>c.id===value?.chatId);
  if(space==="personal")return {projectId:null,chatId:found&&!found.projectId?found.id:null};
  const projectId=state.projects.some(p=>p.id===value?.projectId)?value.projectId:
    state.projects.some(p=>p.id===found?.projectId)?found.projectId:state.projects[0]?.id||null;
  return {projectId,chatId:found&&found.projectId===projectId&&projectId?found.id:null};
}
export function initWorkspaces(state){
  const legacy=state.workspaceProfiles==null;
  const found=state.chats.find(c=>c.id===state.activeChatId);
  const oldSpace=(found?found.projectId:state.activeProjectId)?"work":"personal";
  const space=names.includes(state.activeWorkspace)?state.activeWorkspace:oldSpace;
  const profiles=state.workspaceProfiles||{};
  // On first migration, use the agreed defaults. Keep the existing work
  // effort/output settings and local model name; never change chat data.
  state.workspaceProfiles={
    work:workspaceProfile(profiles.work??{...state.settings,provider:"apimira",lachugaModel:"claude-opus-5-5"},"work"),
    personal:workspaceProfile(profiles.personal??{...state.settings,provider:"lachuga",lachugaModel:"deepseek-v4.1-flash-1017-abliterated"},"personal")
  };
  const existing=state.workspaceSelections||{};
  const current={projectId:state.activeProjectId,chatId:state.activeChatId};
  state.workspaceSelections={
    work:selection(state,"work",existing.work??(oldSpace==="work"?current:{})),
    personal:selection(state,"personal",existing.personal??(oldSpace==="personal"?current:{}))
  };
  state.activeWorkspace=space;
  const chosen=state.workspaceSelections[space];
  state.activeProjectId=chosen.projectId;
  state.activeChatId=chosen.chatId;
  Object.assign(state.settings,state.workspaceProfiles[space]);
  return legacy;
}
export function captureWorkspace(state){
  const space=state.activeWorkspace;
  if(!names.includes(space)||!state.workspaceProfiles||!state.workspaceSelections)return;
  state.workspaceProfiles[space]=workspaceProfile(state.settings,space);
  state.workspaceSelections[space]=selection(state,space,{projectId:state.activeProjectId,chatId:state.activeChatId});
}
export function switchWorkspace(state,space,target){
  if(!names.includes(space))throw Error("Неизвестное пространство");
  if(!state.workspaceProfiles)initWorkspaces(state);
  captureWorkspace(state);
  const next=selection(state,space,target??state.workspaceSelections[space]);
  state.activeWorkspace=space;
  state.activeProjectId=next.projectId;
  state.activeChatId=next.chatId;
  Object.assign(state.settings,state.workspaceProfiles[space]);
  state.workspaceSelections[space]=next;
}
export function workspaceArchive(state){
  captureWorkspace(state);
  return {activeWorkspace:state.activeWorkspace,workspaceProfiles:structuredClone(state.workspaceProfiles),
    workspaceSelections:structuredClone(state.workspaceSelections)};
}
