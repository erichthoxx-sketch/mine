import test from 'node:test';
import assert from 'node:assert/strict';
import { newOnly, fromSimplenoteJson } from '../writer/js/notecalc.js';
const n = (sid, text) => Object.freeze({ sid, text });
const ids = xs => xs.map(x=>x.sid);
test('duplicate new id keeps the first note and exact reference',()=>{
 const first=n('a','first'), later=n('a','later');
 const got=newOnly(Object.freeze([first,later]),[]);
 assert.equal(got.length,1); assert.equal(got[0],first);
});
test('existing ids and duplicates do not enter result',()=>{
 const a=n('a','a'), b=n('b','b'), c=n('c','c');
 assert.deepEqual(newOnly([a,b,a,c,b],[n('a','old')]),[b,c]);
});
test('unidentified notes remain distinct including repeated blank id',()=>{
 const ns=[n('','one'),n('','two'),{},n(null,'three'),n(false,'four'),n(0,'five')];
 assert.deepEqual(newOnly(ns,[n('','old')]),ns);
});
test('exact id identity, case and whitespace retained',()=>{
 const ns=[n('A','1'),n('a','2'),n(' A','3'),n('A','4'),n(7,'5'),n('7','6')];
 assert.deepEqual(ids(newOnly(ns,[])),['A','a',' A',7,'7']);
});
test('special strings are ordinary identifiers, not prototype keys',()=>{
 const ns=[n('__proto__','1'),n('constructor','2'),n('__proto__','3'),n('toString','4')];
 assert.deepEqual(ids(newOnly(ns,[])),['__proto__','constructor','toString']);
});
test('null and undefined existing preserve same-batch protection',()=>{
 const ns=[n('a','1'),n('a','2')];
 assert.deepEqual(ids(newOnly(ns,null)),['a']); assert.deepEqual(ids(newOnly(ns,undefined)),['a']);
});
test('no change to input arrays or object references, result distinct array',()=>{
 const a=n('a','1'), b=n('b','2'), existing=Object.freeze([n('c','old')]), input=Object.freeze([a,b]);
 const got=newOnly(input,existing); assert.notEqual(got,input); assert.equal(got[0],a); assert.equal(got[1],b);
 assert.deepEqual(input,[a,b]); assert.deepEqual(ids(existing),['c']);
});
test('repeat import after saving previous result adds nothing',()=>{
 const ns=[n('a','1'),n('a','2'),n('b','3')], first=newOnly(ns,[]);
 assert.deepEqual(ids(first),['a','b']); assert.deepEqual(newOnly(ns,first),[]);
});
test('empty incoming',()=>assert.deepEqual(newOnly([], [n('a','1')]),[]));
test('duplicate Simplenote ids from synthetic import are added only once',()=>{
 const p={activeNotes:[{id:'one',content:'first'},{id:'one',content:'second'},{id:'two',content:'distinct'}],trashedNotes:[]};
 const got=fromSimplenoteJson(p); assert.deepEqual(newOnly(got,[]).map(x=>x.text),['first','distinct']);
});
