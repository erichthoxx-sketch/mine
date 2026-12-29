import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { trackedEpisodeBlob, attachEpisodeGoals } from '../site/episode-metrika.js';
const origin='https://lanafreitag.ru';
const html='<!doctype html><body>test\n<script>\n"use strict";\nwindow.game=true;</script>';
function fake(){
  let listener=null, active=true;
  const source={}, goals=[];
  const frame={contentWindow:source};
  const win={location:{origin},addEventListener:(n,fn)=>{assert.equal(n,'message');listener=fn},
    removeEventListener:(n,fn)=>{assert.equal(listener,fn);listener=null}};
  const release=attachEpisodeGoals(win,frame,(...args)=>goals.push(args),()=>active);
  const emit=(name,pov='margo',over={})=>listener?.({origin,source,data:{kind:'freitag-vn-v1',name,pov},...over});
  return {emit,release,goals,stop:()=>{active=false},frame};
}
test('bootstrap precedes original game script and leaves original blob unchanged',async()=>{
  const b=new Blob([html],{type:'text/html'});
  const tracked=await trackedEpisodeBlob(b), out=await tracked.text();
  assert.ok(out.indexOf('postMessage')<out.indexOf('window.game'));
  assert.equal(await b.text(),html);
  assert.equal(out.replace(/<script>\(function\(\)\{[\s\S]*?\}\)\(\);<\/script>/,''),html);
});
test('unknown or ambiguous game template is not modified',async()=>{
  for(const s of ['<script>other</script>',html+html]){
    const b=new Blob([s]);assert.equal(await trackedEpisodeBlob(b),b);
  }
});
test('bridge sends only selected event names and no choices or identifiers',async()=>{
  const out=await (await trackedEpisodeBlob(new Blob([html]))).text();
  const script=out.match(/<script>([\s\S]*?)<\/script>/)[1];
  let listener;
  const messages=[], window={parent:{postMessage:(data,target)=>messages.push([JSON.parse(JSON.stringify(data)),target])},
    addEventListener:(n,fn)=>{assert.equal(n,'vysotka');listener=fn}};
  vm.runInNewContext(script,{window, location:{origin}});
  listener({detail:{name:'start',pov:'roman',choice:'secret',token:'not forwarded'}});
  listener({detail:{name:'floor_echo',pov:'roman'}});
  listener({detail:{name:'start',pov:'unknown'}});
  assert.deepEqual(messages,[[{kind:'freitag-vn-v1',name:'start',pov:'roman'},origin]]);
});
test('four goals, only once per frame, no goal params',()=>{
  const f=fake();for(const n of ['start','first_choice','first_choice','finish','chapter_open','chapter_open','start'])f.emit(n);
  assert.deepEqual(f.goals,[['vn_start'],['vn_first_choice'],['vn_finish'],['vn_read']]);
});
test('direct reading and unsolicited stages before actual game are excluded',()=>{
  const f=fake();f.emit('chapter_open');f.emit('prologue_open');f.emit('finish');assert.deepEqual(f.goals,[]);
});
test('resume does not generate start but does support subsequent goal stages',()=>{
  const f=fake();f.emit('resume');f.emit('chapter_open');assert.deepEqual(f.goals,[['vn_read']]);
});
test('rejects wrong sender, origin, role, namespace, extra fields and non-allowlisted events',()=>{
  const f=fake();f.emit('start','margo',{origin:'https://wrong.example'});f.emit('start','margo',{source:{}});
  f.emit('start','book');f.emit('start','margo',{data:{kind:'wrong',name:'start',pov:'margo'}});
  f.emit('start','margo',{data:{kind:'freitag-vn-v1',name:'start',pov:'margo',choice:'x'}});
  f.emit('__proto__');f.emit('floor_echo');assert.deepEqual(f.goals,[]);
});
test('closed/detached player stops forwarding',()=>{
  const f=fake();f.emit('start');f.stop();f.emit('finish');f.release();f.emit('chapter_open');
  assert.deepEqual(f.goals,[['vn_start']]);
});
