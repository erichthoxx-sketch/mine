import {test} from 'node:test';
import assert from 'node:assert/strict';
import {queueFacts,queueGroups} from '../writer/js/piracy-queue.js';

const today='2026-12-25';
const f = (id,more={})=>({id,bookId:'a',title:'Тестовая книга',url:'https://example.com/'+id,host:'example.com',status:'new',foundAt:'2026-12-23T12:00:00Z',...more});
const confirmed = kind=>({ownerEvidence:{kind,at:'2026-12-24T11:00:00Z',chapterDate:'2026-12-22'}});
test('only actual owner confirmation gives full / paid status; search is never confirmation',()=>{
  assert.equal(queueFacts(f('hint',{evidence:{allegation:'full_hint'}}),today).proof,'likely');
  assert.equal(queueFacts(f('unknown',{sure:true}),today).proof,'unknown');
  assert.equal(queueFacts(f('missing',{ownerEvidence:{kind:'full'}}),today).proof,'unknown');
  assert.equal(queueFacts(f('confirmed',confirmed('full')),today).proof,'full');
  assert.equal(queueFacts(f('paid',confirmed('paid')),today).rank,1);
});
test('contact due dates are not invented, overdue means past a recorded deadline',()=>{
  const valid=confirmed('full');
  const sent=f('sent',{...valid,status:'sent',sentAt:'2026-12-20T12:00:00Z'});
  assert.equal(queueFacts(sent,today).responseDue,'2026-12-23');
  assert.equal(queueFacts(sent,today).overdue,true);
  assert.equal(queueFacts(f('today',{...sent,sentAt:'2026-12-22T12:00:00Z'}),today).overdue,false);
  assert.equal(queueFacts(f('bad',{...valid,status:'sent'}),today).responseDue,'');
  assert.equal(queueFacts(f('bad',{...valid,status:'sent'}),today).dateKnown,false);
  assert.equal(queueFacts(f('submitted',{...valid,status:'search',searchAt:'2026-12-24T12:00:00Z',litnetAt:'2026-12-23T12:00:00Z'}),today).last.to,'в поисковики');
});
test('uncheckable or missing search results do not set removal or erase confirmed scope',()=>{
  const row=f('recheck',{...confirmed('full'),status:'sent',checkState:'not-observed',checkAttemptAt:'2026-12-24T00:00:00Z'});
  const q=queueFacts(row,today);
  assert.equal(q.proof,'full');assert.equal(q.closed,false);assert.equal(q.recheckFrom,'2026-12-27');
  assert.equal(queueFacts(f('gone',{...row,status:'gone'}),today).proof,'gone');
  assert.equal(queueFacts(f('skip',{...row,status:'skip'}),today).proof,'skip');
});
test('group only designated mirrors, preserve individual evidence and archive states across filters',()=>{
  const base=f('base',confirmed('full')), mirror=f('mirror',{mirrorOf:'base',checkState:'uncheckable'}),
    done=f('gone',{mirrorOf:'base',status:'gone'}), other=f('other',{bookId:'b',mirrorOf:'base'});
  const rows=[base,mirror,done,other];
  const active=queueGroups(rows,today);
  assert.deepEqual(active.map(g=>[g.rows.map(r=>r.id),g.total]),[[['base','mirror'],3],[['other'],1]]);
  assert.deepEqual(queueGroups(rows,today,{filter:'uncheckable'}).map(g=>g.rows.map(r=>r.id)),[['mirror']]);
  assert.deepEqual(queueGroups(rows,today,{filter:'gone'}).map(g=>g.rows.map(r=>r.id)),[['gone']]);
  assert.deepEqual(queueGroups(rows,today,{book:'b'}).map(g=>g.rows.map(r=>r.id)),[['other']]);
  assert.deepEqual(queueGroups(rows,today,{filter:'confirmed'}).map(g=>g.rows.map(r=>r.id)),[['base']]);
});
test('priority is overdue, fresh paid, full, then unverified; read-only input',()=>{
  const list=[f('hint',{evidence:{allegation:'full_hint'}}),f('full',confirmed('full')),f('paid',confirmed('paid')),
    f('delay',{...confirmed('full'),status:'sent',sentAt:'2026-12-19T12:00:00Z'})];
  const before=JSON.stringify(list);
  assert.deepEqual(queueGroups(list,today).map(g=>g.rows[0].id),['delay','paid','full','hint']);
  assert.equal(JSON.stringify(list),before);
});
test('Marketing -> Pirates route renders actual queue UI, filters and isolated mirror statuses',async()=>{
  globalThis.location=new URL('http://127.0.0.1/writer/');
  globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
  globalThis.window={addEventListener:()=>{}};
  globalThis.document={addEventListener:()=>{}};
  // Stub unrelated timers started by importing other Marketing views.
  const realInterval=globalThis.setInterval;
  globalThis.setInterval=()=>0;
  try {
    const {marketingView}=await import('../writer/js/views/marketing.js');
    const all=[f('full',confirmed('full')),f('mirror',{mirrorOf:'full',checkState:'uncheckable'}),f('gone',{status:'gone',mirrorOf:'full'})];
    const c={today,settings:{piracy:{off:true}},data:{w_piracy:all},wbooks:[]};
    const h=marketingView({ctx:()=>c},'piracy').html;
    assert.match(h,/Очередь по адресам/);
    assert.match(h,/data-chg="pr.queueFilter"/);
    assert.match(h,/data-chg="pr.queueBook"/);
    assert.match(h,/Связанные владельцем адреса · 2 из 3/);
    assert.match(h,/Полная копия · подтверждена владельцем/);
    assert.match(h,/Содержимое не проверено/);
    assert.match(h,/Не удалось проверить выдачу/);
    assert.doesNotMatch(h,/Отмечено удаленным/);
    assert.match(h,/data-act="pr.mine" data-id="mirror"/);
    const logged=f('journal',{contactHistory:[{type:'sent',channel:'site',day:'2026-12-24',note:'Отправлено вручную'},{type:'reply',channel:'site',day:'2026-12-25',note:'Ответ <img src=x onerror=alert(1)>'},{type:'check',channel:'page',day:'2026-12-25',note:'Скачивания нет'}]});
    c.data.w_piracy=[logged];
    const j=marketingView({ctx:()=>c},'piracy').html;
    assert.match(j,/История обращений · 3/);
    assert.match(j,/Обращения отмечены/);
    assert.match(j,/Последнее обращение: сайту/);
    assert.match(j,/Ответ &lt;img/);
    assert.doesNotMatch(j,/<img src=x onerror=/);
    assert.match(j,/Скачивания нет/);
    assert.match(j,/data-act="pr.mine" data-id="journal"/);
    assert.doesNotMatch(j,/data-act="pr.write" data-id="journal"/);

    for (const [count,word] of [[1,'адрес'],[2,'адреса'],[5,'адресов']]) {
      c.data.w_piracy=Array.from({length:count},(_,i)=>f('example-'+i));
      assert.ok(marketingView({ctx:()=>c},'piracy').html.includes('Очередь по адресам</h2><span class="small muted">'+count+' '+word+'</span>'));
    }
  } finally {globalThis.setInterval=realInterval;delete globalThis.window;delete globalThis.document;delete globalThis.location;delete globalThis.localStorage;}
});
