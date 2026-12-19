import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCueConfig, cueMatch } from '../writer/js/piracy-public-cue.js';
import { recheckFromSearch } from '../writer/js/piracyscan.js';
import { claimAllowed } from '../writer/js/piracy-evidence.js';

const cue='Глава 27 Последний трамвай', revision='2027-01-03T08:00:00Z';
const url='https://copy.example.org/book';
const approved={cue,publicPage:'https://author.example.org/book',bookId:'book',consent:true};

test('public cue needs consent and literal title on same canonical URL',()=>{
  const cfg=makeCueConfig(approved,revision);
  assert.ok(cfg);
  assert.equal(makeCueConfig({...approved,consent:false},revision),null);
  assert.equal(makeCueConfig({...approved,cue:'trick " site:other.test'},revision),null);
  assert.equal(makeCueConfig({...approved,publicPage:'https://192.168.10.1/book'},revision),null);
  assert.equal(cueMatch({url,title:'Не то',snip:cue},url,cfg),false);
  assert.equal(cueMatch({url:url+'/other',title:cue},url,cfg),false);
  assert.equal(cueMatch({url,title:cue+'чик'},url,cfg),false);
  assert.equal(cueMatch({url:url+'?utm_source=x#anchor',title:'Книга — '+cue},url,cfg),true);
});

test('public cue takes one recheck slot, records a lead, never verifies a copyright complaint',async()=>{
  let publicCue=makeCueConfig(approved,revision);
  const rows=[
    {id:'a',bookId:'book',url,status:'gone',sure:false,title:'Книга'},
    {id:'b',bookId:'other',url:'https://else.example.org/path',status:'sent',title:'Другая'},
    {id:'c',bookId:'extra',url:'https://extra.example.org/path',status:'sent',title:'Ещё'},
  ];
  const searches=[];
  const app={ctx:()=>({data:{w_piracy:rows},settings:{piracy:{publicCue}}}),store:{patch:async(coll,id,p)=>{
    assert.equal(coll,'w_piracy');
    Object.assign(rows.find(r=>r.id===id),p);
  }}};
  const fixture={now:()=>Date.parse('2027-01-04T00:00:00Z'),lookup:async(query,options)=>{
    searches.push([query,options]);
    return {name:'fixture',res:[{url,title:cue,snip:'do not persist this passage'}]};
  }};
  assert.equal(await recheckFromSearch(app,fixture),2);
  assert.equal(searches.length,2);
  assert.deepEqual(searches[0],[`site:copy.example.org "${cue}"`,{allowSparse:true}]);
  assert.equal(rows[0].status,'gone');
  assert.equal(rows[0].cueSignal.review,'needs-review');
  assert.equal(claimAllowed(rows[0]),false);
  assert.equal(JSON.stringify(rows).includes('do not persist'),false);
  publicCue=null;
  searches.length=0;
  await recheckFromSearch(app,fixture);
  assert.equal(searches.some(([q])=>q.includes(cue)),false);
});

