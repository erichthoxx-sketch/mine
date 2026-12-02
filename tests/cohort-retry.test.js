import test from 'node:test';
import assert from 'node:assert/strict';
import {cohortDue,cohortIdToken} from '../js/cohorts.js';
const at='2026-12-02T08:38:00Z',now=Date.parse(at);
test('legacy auth network failure is eligible for retry in 15 minutes',()=>{
 const d={cohortsAt:at,cohortsErr:'Firebase: Error (auth/network-request-failed).'};
 assert.equal(cohortDue(d,now+14*60000),false);
 assert.equal(cohortDue(d,now+15*60000),true);
});
test('successful and potentially created requests retain daily interval',()=>{
 assert.equal(cohortDue({cohortsAt:at},now+19*3600000),false);
 assert.equal(cohortDue({cohortsAt:at},now+20*3600000),true);
 assert.equal(cohortDue({cohortsAttemptAt:at,cohortsErr:'auth/network-request-failed',cohortsRetryable:false},now+15*60000),false);
});
test('transient Firebase auth failure retries only token acquisition',async()=>{
 let count=0; const u={getIdToken:async()=>{if(++count===1)throw Object.assign(Error('network'),{code:'auth/network-request-failed'});return 'test';}};
 assert.equal(await cohortIdToken(u,async()=>{}),'test');assert.equal(count,2);
});
test('other auth errors not retried',async()=>{
 let n=0;await assert.rejects(cohortIdToken({getIdToken:async()=>{n++;throw Error('expired');}},async()=>{}));assert.equal(n,1);
});
