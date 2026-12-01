import test from 'node:test';
import assert from 'node:assert/strict';
import { launchPlan, budgetCheck, FIRST_LAUNCH, recommendedLaunchGoal } from '../direct/js/launchcalc.js';

const cfg = {...FIRST_LAUNCH, publicationDate:'2026-11-09', subscriptionDate:'2026-11-16', campaignId:'71'};
const metrika = {goals:[{id:215,name:'Добавление в библиотеку'},{id:220,name:'Покупка книги'}]};
const plan = (campaign) => launchPlan(cfg,{today:'2026-12-01',metrika,royalty:82.99,campaigns:[{id:71,...campaign}]});

test('Purchase-only campaign uses its actual weekly limit, not the free-chapter split',()=>{
  const p=plan({goal:220,budget:{kind:'week',amount:3000}});
  assert.equal(p.money.purchaseOnly,true);
  assert.equal(p.money.paidWeek,3000);
  assert.equal(p.money.budget,3000);
  assert.equal(p.money.freeBudget,0);
  const b=budgetCheck(p);
  assert.equal(b.lines.some(x=>x.k==='learn'||x.k==='lib'||x.k==='month'),false);
  assert.match(b.lines[0].text,/3000 ₽ в неделю/);
  assert.match(b.lines[1].text,/82.99/);
});
test('Period limit does not invent a weekly budget',()=>{
  const p=plan({goal:220,budget:{kind:'period',amount:15000}});
  assert.equal(p.money.paidWeek,null);
  assert.equal(p.money.budget,15000);
  assert.equal(p.money.limitKind,'period');
});
test('Unknown purchase campaign limit is not replaced with a manual plan',()=>{
  const p=plan({goal:220});
  assert.equal(p.money.budget,null);
  assert.equal(budgetCheck(p).ok,false);
});
test('Library campaign retains the existing two-phase calculation',()=>{
  const p=plan({goal:215,budget:{kind:'week',amount:3000}});
  assert.equal(!!p.money.purchaseOnly,false);
  assert.ok(p.money.freeBudget>0);
  assert.ok(budgetCheck(p).lines.some(x=>x.k==='learn'));
});

 test('Purchase strategy stays on the purchase goal even before sufficient conversion evidence',()=>{
  const p=plan({goal:220,budget:{kind:'week',amount:3000}});
  assert.equal(recommendedLaunchGoal({...p,purchaseDataReady:false,buy7:null}).id,220);
  assert.equal(recommendedLaunchGoal({...p,phase:'free',purchaseDataReady:false}).id,220);
});
test('Library strategy keeps the prior recommendation until the purchase evidence is sufficient',()=>{
  const p=plan({goal:215,budget:{kind:'week',amount:3000}});
  assert.equal(recommendedLaunchGoal({...p,purchaseDataReady:false,buy7:0}).id,215);
  assert.equal(recommendedLaunchGoal({...p,purchaseDataReady:true,buy7:10}).id,220);
});
