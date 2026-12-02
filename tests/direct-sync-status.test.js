import test from 'node:test';
import assert from 'node:assert/strict';
import {refreshIdentity,assertRefreshIdentity,sameAccount,retryChangedConnection} from '../direct/js/refresh-identity.js';
import {syncSummary} from '../direct/js/views/sync-status.js';
const app=s=>({ctx:()=>({settings:s}),store:{user:{uid:'u'}}});
const s={directToken:'test',direct:{proxy:'https://test.example/',metrika:{counterId:7,goals:[{id:1,name:'A'},{id:2,name:'B'}]}}};
test('renaming and reordering the same goal IDs does not abort refresh',()=>{
 const a=refreshIdentity(app(s)),b=refreshIdentity(app({...s,direct:{...s.direct,proxy:'https://test.example',metrika:{counterId:'7',goals:[{id:'2',name:'new'},{id:'1'}]}}}));
 assert.doesNotThrow(()=>assertRefreshIdentity(a,b));
});
test('changed token, counter, goal or account is still rejected',()=>{
 const a=refreshIdentity(app(s));
 for(const b of [{...a,token:'new'},{...a,counter:'8'},{...a,goals:['3']},{...a,client:'other'},{...a,sandbox:true}]) assert.throws(()=>assertRefreshIdentity(a,b),e=>e.code==='DIRECT_CONTEXT_CHANGED');
 assert.equal(sameAccount(a,{...a,client:'other'}),false);
});
test('retry once for changed request context, never retry a different account',async()=>{
 let n=0;const err=Object.assign(Error('changed'),{code:'DIRECT_CONTEXT_CHANGED'});
 assert.equal(await retryChangedConnection(async()=>{if(++n===1)throw err;return 'ok';},()=>true),'ok');assert.equal(n,2);
 n=0;await assert.rejects(retryChangedConnection(async()=>{n++;throw err;},()=>false));assert.equal(n,1);
});
test('compact status does not call incomplete reports up to date',()=>{
 const today='2026-12-01',at=today+'T12:00:00Z',now=Date.parse(at),base={today,now,main:{at},stats:{at,spendTo:today,incomeAt:at,mAt:at,convTo:today},mk:{at},settings:{direct:{metrika:{counterId:7}}}};
 assert.match(syncSummary(base).text,/актуальны/);
 const result=syncSummary({...base,stats:{...base.stats,convMissing:[{cid:1,goal:2}]}});
 assert.match(result.text,/Покупки/);assert.equal(result.kind,'warnc');
 assert.match(syncSummary({...base,stats:{...base.stats,spendTo:'2026-11-30'}}).text,/Расходы/);
});
