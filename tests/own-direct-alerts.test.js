import test from 'node:test';
import assert from 'node:assert/strict';
import {isOwnDirect,targetAlert,addDays} from '../js/calc.js';
import {reportDue,campaignVerdict,partnerOf} from '../js/adroi.js';
test('self managed campaigns never enter contractor report reminders',()=>{
 for(const c of [{id:'direct_123'},{id:'a',src:'direct'},{id:'direct_789',channel:'own'}]){
  assert.equal(isOwnDirect(c),true);
  assert.equal(targetAlert(c,{}),null);
  assert.equal(reportDue({...c,start:'2026-11-01'},[],'2026-12-03'),false);
 }
 assert.equal(reportDue({id:'contractor',channel:'litnet',start:'2026-11-01'},[],'2026-12-03'),true);
});
test('incomplete expense cannot yield an ROI verdict',()=>{
 assert.equal(campaignVerdict({status:'active',days:30,baseline:100,spendSource:'incomplete'},{returnShare:4}).kind,'wait');
});

test('an externally managed campaign paid by the author retains its contractor',()=>{
 const c={id:'k1',name:'Иванова, ноябрь',channel:'own',start:'2026-11-01'};
 assert.equal(isOwnDirect(c),false);assert.equal(reportDue(c,[],'2026-12-03'),true);
 assert.equal(partnerOf(c,[{id:'p',name:'Иванова'}]).id,'p');
});
