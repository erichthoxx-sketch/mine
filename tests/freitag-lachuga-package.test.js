import test from "node:test";
import assert from "node:assert/strict";
import {lachugaPackageSummary} from "../ai/expenses.js";
test("Lachuga prepaid package uses actual balance, not raw model usage",()=>{
  assert.deepEqual(lachugaPackageSummary(100000000),{remainingTokens:100000000,spentTokens:0,spentRub:0,remainingRub:510});
  const result=lachugaPackageSummary(99990000);
  assert.equal(result.spentTokens,10000);
  assert.equal(result.spentRub,.051);
  assert.equal(result.remainingRub,509.949);
  for(const value of [null,undefined,-1,100000001,12.5])assert.equal(lachugaPackageSummary(value),null);
});
