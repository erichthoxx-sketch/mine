import {test} from 'node:test';import assert from 'node:assert/strict';
import {destination,gatewayReady,boot,OWNER_ORIGIN,OSI} from '../ai/entry.js';
import {onRequest} from '../functions/ai/workbench/[[path]].js';
const response=(status=200,version='unified-owner-v1')=>Response.json({ok:true,version},{status});
const loc=(href)=>({href,replace(s){this.redirect=s}});
const document={querySelector:()=>({hidden:true})};
test('installed root enters OSI, existing deep links and chat route unchanged',()=>{
assert.equal(destination(OWNER_ORIGIN+'/ai/'),OSI);for(const path of ['/ai/?view=chat','/ai/#qwen-windows','/ai/?view=book','/ai/workbench/'])assert.equal(destination(OWNER_ORIGIN+path),null);assert.equal(destination('https://preview.example/ai/'),null);});
test('unavailable/unrecognized backend preserves old chats and no redirects',async()=>{let calls=0;for(const f of [()=>response(503),()=>response(200,'wrong'),()=>{throw Error('offline')}]){const l=loc(OWNER_ORIGIN+'/ai/');assert.equal(await boot({loc:l,fetcher:f,doc:document,load:()=>{calls++}}),'chat');assert.equal(l.redirect,undefined);}assert.equal(calls,3);});
test('ready gateway redirects root once, chat still opens the exact old app',async()=>{const l=loc(OWNER_ORIGIN+'/ai/');assert.equal(await boot({loc:l,fetcher:()=>response(),doc:document,load:()=>{throw Error('must not start chat')}}),'osi');assert.equal(l.redirect,OSI);const ch=loc(OWNER_ORIGIN+'/ai/?view=chat');assert.equal(await boot({loc:ch,fetcher:()=>response(),doc:document,load:()=>{}}),'chat');assert.equal(ch.redirect,undefined);});
test('bridge requires exact owner origin, method and CSRF, never forwards bearer',async()=>{let calls=0;const env={FREITAG_WORKBENCH_GATEWAY:{fetch:async r=>{calls++;assert.equal(new URL(r.url).origin,OWNER_ORIGIN);return response()}}};
for(const r of [new Request('https://bad.example/ai/workbench/'),new Request(OWNER_ORIGIN+'/ai/workbench/session',{method:'POST',headers:{origin:'https://bad.example'}}),new Request(OWNER_ORIGIN+'/ai/workbench/health',{headers:{authorization:'Bearer test'}})])assert.ok((await onRequest({request:r,env})).status>=400);assert.equal(calls,0);assert.equal((await onRequest({request:new Request(OWNER_ORIGIN+'/ai/workbench/health'),env})).status,200);assert.equal(calls,1);});
test('missing binding returns clean error, no fallthrough or mutation',async()=>assert.equal((await onRequest({request:new Request(OWNER_ORIGIN+'/ai/workbench/health'),env:{}})).status,503));
test('stalled health request does not trap the installed app',async()=>assert.equal(await gatewayReady(()=>new Promise(()=>{}),10),false));
