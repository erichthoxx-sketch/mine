import test from 'node:test';
import assert from 'node:assert/strict';
import {isOwnDirect,classifyIncomeCampaigns,targetAlert,addDays} from '../js/calc.js';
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

test('legacy imported name from the reported screenshot is recognized even without src and direct ID',()=>{
 const c={id:'legacy1',name:'Директ: Единая перфоманс-кампания №18 от 07-11-2026',channel:'own',start:'2026-11-07'};
 assert.equal(isOwnDirect(c),true);assert.equal(targetAlert(c,{}),null);assert.equal(reportDue(c,[],'2026-12-03'),false);
 assert.equal(isOwnDirect({...c,partnerId:'agency'}),false);
 assert.equal(isOwnDirect({...c,channel:'litnet'}),false);
});
test('existing linked income records use their source without mutating stored campaigns',()=>{
 const old={id:'k-legacy',name:'Вдова',channel:'own',start:'2026-11-07'};
 const settings={direct:{links:{123:old.id}}};
 const reports=[{id:'report',campaignId:old.id,src:'direct'}];
 assert.equal(isOwnDirect(old,settings),true);assert.equal(isOwnDirect(old,{},reports),true);
 assert.equal(targetAlert(old,{settings}),null);assert.equal(reportDue(old,reports,'2026-12-03'),false);
 assert.equal(classifyIncomeCampaigns([old],settings)[0].src,'direct');assert.equal(old.src,undefined);
 assert.equal(classifyIncomeCampaigns([old],{},reports)[0].src,'direct');
 assert.equal(isOwnDirect(old,{direct:{links:{123:''}}}),false);
});
