import test from 'node:test';
import assert from 'node:assert/strict';
import {recentWriting,saveWritingPlace,readWritingPlace,writingPosition,restoreWritingCaret,bindWritingPlace} from '../writer/js/editor-resume.js';

const mem = () => { const data=new Map(); return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}; };
const book = (id,fileId,tabs=[])=>({id,fileId,mimeType:'application/vnd.google-apps.document',tabs});
test('recent writing reflects actual last opened chapter, including prologue and custom titles',()=>{
  const io=mem(), one=book('a','doc-a',[{title:'Пролог',tabId:'p'},{title:'Глава 2',tabId:'ch2'}]),
        two=book('b','doc-b',[{title:'Знакомство',tabId:'c'},{title:'Эпилог',tabId:'e'}]);
  assert.equal(recentWriting('owner',[one,two],io),null);
  saveWritingPlace('owner',{fileId:'doc-b',tabId:'c',title:'Знакомство',at:10},io);
  saveWritingPlace('owner',{fileId:'doc-a',tabId:'p',title:'Пролог',position:{index:4,offset:13},y:250,at:11},io);
  assert.deepEqual(recentWriting('owner',[one,two],io),{book:one,title:'Пролог',tabId:'p',to:'/ed/a/'+encodeURIComponent('Пролог')});
  assert.equal(recentWriting('owner',[two],io).title,'Знакомство');
  assert.equal(recentWriting('other',[one,two],io),null);
  assert.deepEqual(readWritingPlace('owner',{fileId:'doc-a',tabId:'p',title:'Пролог'},io).position,{index:4,offset:13});
});
test('stable Drive file and tab identity survive renaming and cannot reuse a replaced chapter',()=>{
  const io=mem();
  saveWritingPlace('owner',{fileId:'doc-a',tabId:'p',title:'Пролог',position:{index:1,offset:3},y:20},io);
  const renamed=book('different-book-id','doc-a',[{title:'Новое начало',tabId:'p'}]);
  assert.deepEqual(recentWriting('owner',[renamed],io),{book:renamed,title:'Новое начало',tabId:'p',to:'/ed/different-book-id/'+encodeURIComponent('Новое начало')});
  assert.equal(recentWriting('owner',[book('b','doc-a',[{title:'Пролог',tabId:'replacement'}])],io),null);
  assert.equal(recentWriting('owner',[book('b','doc-new',[{title:'Пролог',tabId:'p'}])],io),null);
  saveWritingPlace('owner',{fileId:'doc-a',tabId:'p',title:'Новое начало'},io);
  assert.equal(readWritingPlace('owner',{fileId:'doc-a',tabId:'p',title:'Новое начало'},io).y,20);
  assert.equal(readWritingPlace('owner',{fileId:'doc-a',tabId:'replacement',title:'Новое начало'},io),null);
  assert.equal(recentWriting('owner',[book('legacy','doc-a',[{title:'Новое начало'}])],io).tabId,'p');
});
function fakeEditor(coarse = false){
  let caret, base, charCount=0, focus=0;
  let rafId=0,timerId=0,scroll=0;
  const raf=new Map(), timers=new Map(), dl=new Map(), wl=new Map(), el=new Map();
  const n1={nodeType:3,textContent:'Абв',length:3}, n2={nodeType:3,textContent:'Где',length:3};
  const b1={nodeType:1,textContent:'Первый',nodes:[]}, b2={nodeType:1,textContent:'АбвГде',nodes:[n1,n2]};
  n1.parentNode=n2.parentNode=b2;
  const sel={anchorNode:n2,anchorOffset:1,isCollapsed:true,removeAllRanges(){caret=null;},addRange(r){caret=r.start;}};
  const win={get scrollY(){return scroll;},scrollTo(_x,y){scroll=y;},matchMedia:()=>({matches:coarse}),
    requestAnimationFrame(fn){raf.set(++rafId,fn);return rafId;},cancelAnimationFrame(id){raf.delete(id);},
    setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);},
    addEventListener:(k,fn)=>wl.set(k,fn), removeEventListener:k=>wl.delete(k)};
  const editor={isConnected:true,childNodes:[b1,b2],contains:n=>[n1,n2,b1,b2,editor].includes(n),
    focus(){focus++;}, addEventListener:(k,fn)=>el.set(k,fn),removeEventListener:k=>el.delete(k)};
  const doc={body:{},get activeElement(){return doc.body;},getSelection:()=>sel,defaultView:win,
    addEventListener:(k,fn)=>dl.set(k,fn),removeEventListener:k=>dl.delete(k),
    createTreeWalker(b){let i=0;return {nextNode(){return b.nodes[i++];}};},
    createRange(){return {selectNodeContents(b){base=b;},setEnd(n,o){charCount=(base.nodes[0]===n?0:3)+o;},toString(){return 'x'.repeat(charCount);},
      setStart(n,o){this.start=[n,o];},collapse(){}};}};
  b1.parentNode=b2.parentNode=editor;editor.ownerDocument=doc;
  const run=m=>{for(const [id,fn] of [...m]){m.delete(id);fn();}};
  return {editor,sel,n1,n2,win,events:dl,get caret(){return caret;},get focus(){return focus;},paint:()=>run(raf),flush:()=>run(timers)};
}
test('records paragraph-relative offset across inline runs and restores exact collapsed caret',()=>{
  const f=fakeEditor();
  assert.deepEqual(writingPosition(f.editor),{index:1,offset:4});
  assert.equal(restoreWritingCaret(f.editor,{index:1,offset:4}),true);
  assert.deepEqual(f.caret,[f.n2,1]);
  assert.equal(restoreWritingCaret(f.editor,{index:1,offset:99}),true);
  assert.deepEqual(f.caret,[f.n2,3]);
  assert.equal(restoreWritingCaret(f.editor,{index:9,offset:0}),false);
});
test('mount restores stored scroll and caret on desktop, then records movement',()=>{
  const saved=globalThis.localStorage;
  globalThis.localStorage=mem();
  try {
    const meta={fileId:'doc',tabId:'tab',title:'Пролог'}, f=fakeEditor();
    saveWritingPlace('id',{...meta,position:{index:1,offset:2},y:570});
    bindWritingPlace(f.editor,meta,'id');
    f.paint();
    assert.equal(f.win.scrollY,570);
    assert.deepEqual(f.caret,[f.n1,2]);
    f.sel.anchorOffset=2;f.win.scrollTo(0,610);f.events.get('selectionchange')();f.flush();
    const moved=readWritingPlace('id',meta);
    assert.deepEqual(moved.position,{index:1,offset:5});assert.equal(moved.y,610);
  } finally { globalThis.localStorage=saved; }
});

test('mobile restores scroll without focusing editor or raising keyboard',()=>{
  const saved=globalThis.localStorage;
  globalThis.localStorage=mem();
  try {
    const meta={fileId:'phone-doc',tabId:'tab',title:'Пролог'}, f=fakeEditor(true);
    saveWritingPlace('phone',{...meta,position:{index:1,offset:2},y:482});
    bindWritingPlace(f.editor,meta,'phone'); f.paint();
    assert.equal(f.win.scrollY,482); assert.equal(f.focus,0);
  } finally { globalThis.localStorage=saved; }
});

