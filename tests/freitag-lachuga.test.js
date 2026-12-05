import test from "node:test";
import assert from "node:assert/strict";
import { LACHUGA_MODELS, LACHUGA_ENDPOINTS, readLachugaModels, readLachugaAccount, estimateLachugaOpusRub } from "../proxy/freitag-lachuga.js";

const env={LACHUGA_API_KEY:"test-only",LACHUGA_ORDER_ID:"test-order"};
test("Лачуга: 10 разрешённых моделей, каталог не запускает генерацию",async()=>{
  assert.equal(new Set(LACHUGA_MODELS).size,10);
  const result=await readLachugaModels(env,async(url,options)=>{
    assert.equal(url,LACHUGA_ENDPOINTS.models);
    assert.equal(options.method,"GET");
    assert.equal(options.redirect,"manual");
    assert.equal(options.headers.Authorization,"Bearer test-only");
    assert.equal(options.headers["X-Lachuga-Order"],undefined);
    return Response.json({data:[{id:LACHUGA_MODELS[0]},{id:"unknown"}]});
  });
  assert.deepEqual(result,[LACHUGA_MODELS[0]]);
});
test("Лачуга: баланс и модели без возврата ключа или номера заказа",async()=>{
  const result=await readLachugaAccount(env,async(url,options)=>{
    assert.equal(url,LACHUGA_ENDPOINTS.account);
    assert.equal(options.headers["X-Lachuga-Order"],"test-order");
    return Response.json({remaining_tokens:100000000,models:LACHUGA_MODELS,secret:"ignored"});
  });
  assert.deepEqual(result,{remainingTokens:100000000,models:LACHUGA_MODELS});
});
test("Лачуга: отсутствие ключа, редирект и неверный баланс не считаются успехом",async()=>{
  await assert.rejects(readLachugaModels({},()=>assert.fail("unexpected request")),/key_not_configured/);
  await assert.rejects(readLachugaModels(env,async()=>new Response("",{status:302})),/upstream_error/);
  await assert.rejects(readLachugaAccount(env,async()=>Response.json({remaining_tokens:null,models:[]})),/invalid_balance/);
});
test("Лачуга: расчёт по оплаченному пакету",()=>{
  assert.equal(estimateLachugaOpusRub(1000000,0),20.4);
  assert.equal(estimateLachugaOpusRub(-1,0),null);
});
