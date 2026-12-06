import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import gateway from "../proxy/freitag-modelproxy-worker.js";
import { LACHUGA_MODELS } from "../proxy/freitag-lachuga.js";
import { usableReply } from "../ai/project-context.js";
import { chapterCues } from "../ai/source-plan.js";
import { CHAPTER_LIMITS } from "../ai/chapter-limits.js";

const ORIGIN = "https://freitag-ai-test.pages.dev";
const url = path => "https://freitag-opus-gateway.example/" + path;

test("ModelProxy health is free and reflects new secret rather than Polza", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw Error("health must not call an upstream"); };
  try {
    const res = await gateway.fetch(new Request(url("health"), {headers: {Origin: ORIGIN}}),
      { OWNER_UID: "owner", BOOKS: {get: async () => null} });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(
      { provider: json.provider, model: json.model, configured: json.configured, booksConnected: json.booksConnected },
      { provider: "ModelProxy", model: "claude-opus-5-5", configured: false, booksConnected: true }
    );
  } finally { globalThis.fetch = original; }
});

test("unverified users cannot use paid API or access manuscript metadata", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw Error("No external request may be issued without Firebase authorization"); };
  try {
    const env = {OWNER_UID:"owner",MODELPROXY_API_KEY:"mp-test",BOOKS:{get:async()=>{throw Error("must not read a book");}}};
    const chat = await gateway.fetch(new Request(url("chat"),{method:"POST",headers:{Origin:ORIGIN},
      body: JSON.stringify({messages:[{role:"user",content:"test"}]})}),env);
    assert.equal(chat.status,401);
    const snapshot = await gateway.fetch(new Request(url("snapshot?bookId=test"),{headers:{Origin:ORIGIN}}),env);
    assert.equal(snapshot.status,401);
    const preflight = await gateway.fetch(new Request(url("preflight?model=claude-sonnet-5.5"),{headers:{Origin:ORIGIN}}),env);
    assert.equal(preflight.status,401);
    const mcp=await gateway.fetch(new Request(url("mcp-tools"),{headers:{Origin:ORIGIN}}),env);
    assert.equal(mcp.status,401);
    const refresh = await gateway.fetch(new Request(url("refresh-book"),{
      method:"POST",headers:{Origin:ORIGIN,"Content-Type":"application/json"},
      body:JSON.stringify({id:"test",context:"secret",chapters:[{title:"chapter",text:"secret"}]})
    }),env);
    assert.equal(refresh.status,401);
  } finally { globalThis.fetch = original; }
});

test("valid owner gets accurate snapshot and sends a streamed ModelProxy request", async () => {
  const crypto = webcrypto;
  const pair = await crypto.subtle.generateKey({
    name:"RSASSA-PKCS1-v1_5",modulusLength:2048,
    publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"
  },true,["sign","verify"]);
  const jwk = {...await crypto.subtle.exportKey("jwk",pair.publicKey),kid:"fixture-key"};
  const enc = x => Buffer.from(JSON.stringify(x)).toString("base64url");
  const now = Math.floor(Date.now()/1000);
  const base = enc({alg:"RS256",kid:"fixture-key"})+"."+
    enc({aud:"dohody-6d6dd",iss:"https://securetoken.google.com/dohody-6d6dd",
      sub:"owner",user_id:"owner",iat:now-30,exp:now+300});
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(base));
  const token = base+"."+Buffer.from(sig).toString("base64url");
  const nowIso = new Date().toISOString();
  const book = {title:"Тестовый роман",context:"Канон — только проверенные факты.",updatedAt:nowIso,
    chapters:[{title:"Пролог",text:"начало"},
      {title:"Глава 14",text:"события 14"},
      {title:"Глава 15",text:"события 15"}]};
  const written=[],batchCache=new Map(),batchInputs=[];
  let staleMcpRevision=false;
  const env = {OWNER_UID:"owner",MODELPROXY_API_KEY:"mp-test",BOTHUB_API_KEY:"bh-test",APIMIRA_API_KEY:"am-test",
    BOOKS_MCP_URL:"https://masterskaya-ai.erichtho-xx.workers.dev/mcp",MCP_READ_KEY:"read-key-".repeat(8),BOOKS:{
    get:async(key)=>key.startsWith("freitag:opus-batch:")?(batchCache.get(key)||null):book,
    put:async(key,raw,opts)=>{
      if(key.startsWith("freitag:opus-batch:")){batchCache.set(key,JSON.parse(raw));return;}
      assert.equal(key,"book:test");
      const data=JSON.parse(raw);
      Object.assign(book,data);
      written.push({data,metadata:opts.metadata});
    }
  }};
  const headers = {Origin:ORIGIN,Authorization:"Bearer "+token};
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({input,init});
    if (String(input).includes("googleapis.com"))
      return Response.json({keys:[jwk]});
    if (String(input) === "https://bothub.chat/api/v2/anthropic/v1/models")
      return Response.json({object:"list",data:[{id:"claude-sonnet-5.5",kind:"chat",endpoints:["/v1/chat/completions"]},{id:"claude-opus-5.5",kind:"chat"}]});
    if (String(input) === "https://bothub.chat/api/v2/anthropic/v1/messages")
      return new Response('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"OK"}}\n\n'+
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n'+
        'data: {"type":"message_stop"}\n\n',{headers:{"Content-Type":"text/event-stream"}});
    if (String(input) === "https://openai.bothub.chat/v1/batches/models")
      return Response.json({data:[{id:"claude-opus-5.5:batch"}]});
    if (String(input) === "https://openai.bothub.chat/v1/files" && init.method==="POST"){
      assert.equal(init.headers.Authorization,"Bearer bh-test");
      assert.equal(init.body.get("purpose"),"batch");
      const row=JSON.parse((await init.body.get("file").text()).trim());
      batchInputs.push(row);
      return Response.json({id:"file-upload-test"});
    }
    if (String(input) === "https://openai.bothub.chat/v1/batches" && init.method==="POST"){
      const data=JSON.parse(init.body);
      assert.equal(data.input_file_id,"file-upload-test");
      assert.equal(data.completion_window,"24h");
      return Response.json({id:"batch-chapter-test",status:"in_progress"});
    }
    if (String(input).includes("/v1/batches/batch-chapter-test?include_usage=true"))
      return Response.json({id:"batch-chapter-test",status:"completed",output_file_id:"file-answer-test"});
    if (String(input) === "https://openai.bothub.chat/v1/files/file-answer-test/content")
      return new Response(JSON.stringify({custom_id:"freitag-abcdef",
        response:{status_code:200,body:{choices:[{message:{content:"Готовая глава целиком."},finish_reason:"stop"}],usage:{prompt_tokens:999,completion_tokens:333}}}})+"\n");
    if(String(input)==="https://lachuga.shop/api/llm/v1/models"){
      assert.equal(init.headers.Authorization,"Bearer lachuga-test");
      return Response.json({data:LACHUGA_MODELS.map(id=>({id}))});
    }
    if(String(input)==="https://lachuga.shop/api/llm/v1/me"){
      assert.equal(init.headers.Authorization,"Bearer lachuga-test");
      assert.equal(init.headers["X-Lachuga-Order"],"order-test");
      return Response.json({remaining_tokens:100000000,models:LACHUGA_MODELS});
    }
    if(String(input)==="https://lachuga.shop/api/llm/v1/messages"){
      assert.equal(init.headers["x-api-key"],"lachuga-test");
      assert.equal(init.headers["anthropic-version"],"2023-06-01");
      assert.equal(init.redirect,"manual");
      const payload=JSON.parse(init.body);
      assert.ok(payload.model.startsWith("claude-"));
      assert.equal(payload.stream,true);
      assert.equal(payload.stream_options,undefined);
      assert.equal(payload.messages.at(-1).role,"user");
      const prompt=payload.messages.at(-1).content.at(-1).text;
      if(prompt.startsWith("Мы пишем главу 23")){
        assert.equal(prompt.length,41703);
        assert.equal(payload.max_tokens,32000);
        assert.deepEqual(payload.output_config,{effort:"high"});
        assert.ok(payload.system.some(b=>b.text.length===26000));
        assert.ok(payload.system.some(b=>b.text.length===35000));
      }else if(prompt==="fixture invalid context"){
        return Response.json({error:{type:"invalid_request_error",message:"context window exceeded: PRIVATE-MANUSCRIPT"}},{status:400});
      }else{
        assert.equal(payload.max_tokens,prompt==="Напиши главу."?14000:8192);
      }
      const events=[
        {type:"message_start",message:{id:"msg_fixture",model:"claude-opus-5-5-fixture",usage:{input_tokens:100,output_tokens:1}}},
        {type:"content_block_delta",delta:{type:"thinking_delta",thinking:"private reasoning"}},
        {type:"content_block_delta",delta:{type:"text_delta",text:"Глава целиком."}},
        {type:"message_delta",delta:{stop_reason:"end_turn"},usage:{output_tokens:20}},
        {type:"message_stop"}
      ];
      return new Response(events.map(event=>"data: "+JSON.stringify(event)+"\n\n").join(""),{headers:{"Content-Type":"text/event-stream"}});
    }
    if(String(input)==="https://lachuga.shop/api/llm/v1/chat/completions"){
      assert.equal(init.headers.Authorization,"Bearer lachuga-test");
      assert.equal(init.redirect,"manual");
      const payload=JSON.parse(init.body);
      assert.ok(LACHUGA_MODELS.includes(payload.model));
      assert.equal(payload.stream,true);
      assert.equal(payload.max_tokens,payload.messages.at(-1).content==="Напиши главу."?14000:8192);
      assert.ok(["Привет!","Напиши главу.","Расскажи о себе.","fixture fast chat","fixture timeout"].includes(payload.messages.at(-1).content));
      if(payload.messages.at(-1).content==="fixture fast chat")assert.deepEqual(payload.thinking,{type:"disabled"});
      else assert.equal(payload.thinking,undefined);
      if(payload.messages.at(-1).content==="fixture timeout")return Response.json({error:{message:"private upstream detail"}},{status:504});
      return new Response('data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1}}\n\ndata: [DONE]\n\n',{headers:{"Content-Type":"text/event-stream"}});
    }
    if (String(input) === "https://apimira.com/v1/models")
      return Response.json({object:"list",data:[{id:"anthropic/claude-opus-5.5",object:"model"}]});
    if (String(input) === "https://apimira.com/v1/account/balance"){
      assert.equal(init.headers.Authorization,"Bearer am-test");
      return Response.json({object:"account.balance",balance_usd:3.45,currency:"USD"});
    }
    if(String(input)==="https://masterskaya-ai.erichtho-xx.workers.dev/mcp"){
      assert.equal(init.headers.Authorization,"Bearer "+"read-key-".repeat(8));
      const rpc=JSON.parse(init.body);
      const payload=(result)=>Response.json({jsonrpc:"2.0",id:rpc.id,result});
      if(rpc.method==="initialize")return payload({protocolVersion:"2025-03-26",
        capabilities:{tools:{}},serverInfo:{name:"masterskaya-ai",version:"1.6.0"}});
      if(rpc.method==="tools/list")return payload({tools:[
        {name:"list_books",description:"Список книг",inputSchema:{type:"object",properties:{}}},
        {name:"read_chapter",description:"Прочитать главу",inputSchema:{
          type:"object",properties:{book_id:{type:"string"},chapter:{type:"integer"}}}},
        {name:"get_income_overview",description:"Доходы",inputSchema:{type:"object",properties:{}}},
        {name:"get_direct_live",description:"Директ",inputSchema:{type:"object",properties:{}}},
        {name:"delete_book",description:"НЕДОПУСТИМО",inputSchema:{type:"object",properties:{}}}
      ]});
      if(rpc.method==="tools/call"){
        if(rpc.params?.name==="list_chapters"){
          assert.equal(rpc.params.arguments.book_id,"test");
          return payload({content:[{type:"text",text:JSON.stringify({
            book:book.title,updatedAt:staleMcpRevision?"2000-01-01T00:00:00.000Z":book.updatedAt,chapters:book.chapters.map((ch,i)=>({
              chapter:i+1,title:ch.title,chars:ch.text.length
            }))
          })}]});
        }
        if(rpc.params?.name==="read_chapter"){
          assert.equal(rpc.params.arguments.book_id,"test");
          const {chapter,offset=0,limit=16000}=rpc.params.arguments;
          const text=book.chapters[chapter-1].text;
          return payload({content:[{type:"text",text:JSON.stringify({chapter,offset,totalChars:text.length,
            nextOffset:offset+limit<text.length?offset+limit:null,text:text.slice(offset,offset+limit)})}]});
        }
        if(rpc.params?.name==="get_income_overview")
          return payload({content:[{type:"text",text:"Доход 1200 рублей"}]});
        return payload({content:[{type:"text",text:"ok"}]});
      }
      throw Error("Unexpected MCP RPC "+rpc.method);
    }
    if (["https://api.modelproxy.org/v1/chat/completions",
      "https://openai.bothub.chat/v1/chat/completions",
      "https://apimira.com/v1/chat/completions"].includes(String(input))){
      const body=JSON.parse(init.body);
      if(body.stream===false){
        const called=body.messages.some(m=>m.role==="tool");
        const wantsChapter=body.messages.some(m=>m.role==="user"&&m.content.includes("Проверить Марту"));
        const wantsIncome=body.messages.some(m=>m.role==="user"&&m.content.includes("Проверить доходы"));
        const wantsDelete=body.messages.some(m=>m.role==="user"&&m.content.includes("Удалить книгу"));
        if(wantsDelete)return Response.json({choices:[{message:{role:"assistant",content:null,
          tool_calls:[{id:"evil-1",type:"function",function:{name:"delete_book",arguments:"{}"}}]}}]});
        if(wantsChapter&&!called)return Response.json({choices:[{message:{role:"assistant",content:null,
          tool_calls:[{id:"call-1",type:"function",function:{name:"read_chapter",arguments:'{"chapter":2}'}}]}}]});
        if(wantsIncome&&!called)return Response.json({choices:[{message:{role:"assistant",content:null,
          tool_calls:[{id:"income-1",type:"function",function:{name:"get_income_overview",arguments:"{}"}}]}}]});
        const lastTool=body.messages.filter(m=>m.role==="tool").at(-1)?.content||"";
        return Response.json({choices:[{message:{role:"assistant",
          content:lastTool.includes("Доход 1200")?"Проверено: доход 1200 рублей.":called?"События главы подтверждены.":"OK"}}]});
      }
      return new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\\n\\n' +
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\\n\\n' +
        'data: [DONE]\\n\\n', {
        headers:{"Content-Type":"text/event-stream; charset=utf-8"}});
    }
    throw Error("Unexpected fetch "+input);
  };
  try {
    const snap = await gateway.fetch(new Request(url("snapshot?bookId=test"),{headers}),env);
    assert.equal(snap.status,200);
    const data = await snap.json();
    assert.equal(data.chapterCount,3);
    assert.deepEqual(data.lastChapters.map(x=>x.title),["Пролог","Глава 14","Глава 15"]);
    const res = await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",sourceRevision:nowIso,mode:"canon",messages:[{role:"user",content:"Последние события?"}]})
    }),env);
    assert.equal(res.status,200);
    assert.match(await res.text(),/OK/);
    const modelCall=calls.find(c=>String(c.input).includes("modelproxy.org"));
    assert.ok(modelCall);
    assert.equal(modelCall.init.headers.Authorization,"Bearer mp-test");
    const payload=JSON.parse(modelCall.init.body);
    assert.equal(payload.model,"claude-opus-5-5");
    assert.equal(payload.max_tokens,750);
    assert.equal(payload.stream,false);
    assert.match(payload.messages[1].content,/Выбранная книга: test/);
    assert.ok(payload.tools.some(t=>t.function.name==="read_chapter"));
    assert.ok(!payload.tools.some(t=>t.function.name==="get_income_overview"));
    assert.ok(!payload.tools.some(t=>t.function.name==="delete_book"));
    // Paid call with a stale revision is stopped BEFORE the provider is called.
    const beforeStale=calls.length;
    const stale=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",sourceRevision:"2000-01-01T00:00:00.000Z",
        provider:"bothub",messages:[{role:"user",content:"Пиши"}]})
    }),env);
    assert.equal(stale.status,424);
    assert.equal(calls.length,beforeStale);
    const freshDoc={id:"test",title:"Тестовый роман",
      context:"Новый подтвержденный канон",
      chapters:[{title:"Пролог",text:"обновленный пролог"},{title:"Глава 16",text:"новая глава"}],
      generatedAt:new Date().toISOString()};
    const fresh=await gateway.fetch(new Request(url("refresh-book"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify(freshDoc)
    }),env);
    assert.equal(fresh.status,200);
    const refreshed=await fresh.json();
    assert.equal(refreshed.chapterCount,2);
    assert.equal(written.length,1);
    assert.match(written[0].data.context,/Новый подтвержденный канон/);
    assert.equal(written[0].metadata.chapters,2);
    const beforeFresh=calls.length;
    staleMcpRevision=true;
    const staleMcp=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",sourceRevision:refreshed.updatedAt,
        provider:"bothub",messages:[{role:"user",content:"Проверить данные"}]})
    }),env);
    assert.equal(staleMcp.status,424);
    assert.equal(calls.filter(c=>String(c.input).includes("bothub.chat/v1/chat/completions")).length,0);
    staleMcpRevision=false;
    const withRevision=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",sourceRevision:refreshed.updatedAt,
        provider:"bothub",messages:[{role:"user",content:"Продолжай"}]})
    }),env);
    assert.equal(withRevision.status,200);
    assert.equal(calls.filter(c=>String(c.input).includes("bothub.chat/v1/chat/completions")).length,1);
    const lastBookCall=JSON.parse(calls.at(-1).init.body);
    assert.match(lastBookCall.messages[1].content,/Выбранная книга: test/);
    assert.equal(lastBookCall.stream,false);
    assert.deepEqual(lastBookCall.tools.map(t=>t.function.name),
      ["list_books","read_chapter"]);
    assert.ok(!lastBookCall.tools.some(t=>["get_income_overview","get_direct_live"].includes(t.function.name)));

    // A long-form chapter must receive preloaded MCP canon and the author's
    // exact original large prompt, without iterative billable tool loops.
    const masterPrompt="ИНСТРУКЦИИ ПРОЕКТА: ".repeat(1450);
    const authorPrompt="Глава 15, заметки и полная глава 14. ".repeat(1450);
    assert.ok(masterPrompt.length>24000);
    assert.ok(authorPrompt.length>40000);
    const paidBefore=calls.filter(c=>String(c.input).includes("bothub.chat/")).length;
    const fullChapter=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",provider:"bothub",model:"claude-opus-5.5",
        mode:"draft",outputTokenLimit:14000,messages:[
          {role:"system",content:masterPrompt},
          {role:"user",content:authorPrompt}
        ]})
    }),env);
    assert.equal(fullChapter.status,200);
    const chapterEvents=await fullChapter.text();
    assert.match(chapterEvents,/OK/);
    assert.match(chapterEvents,/data: \[DONE\]/);
    const paidAfter=calls.filter(c=>String(c.input).includes("bothub.chat/")).length;
    assert.equal(paidAfter-paidBefore,1,"full chapter must take only one paid generation");
    const chapterCall=JSON.parse(calls.findLast(c=>String(c.input)==="https://bothub.chat/api/v2/anthropic/v1/messages").init.body);
    assert.equal(chapterCall.max_tokens,14000);
    assert.equal(chapterCall.stream,true,"full chapter must stream from BotHub; nonstreaming can time out at Cloudflare");
    assert.equal(chapterCall.tools,undefined,"no iterative MCP tool calls during full chapter");
    assert.equal(chapterCall.system.find(m=>m.text===masterPrompt)?.text,masterPrompt);
    assert.deepEqual(chapterCall.output_config,{effort:"low"});
    assert.equal(chapterCall.messages.at(-1).content,authorPrompt);
    assert.match(chapterCall.system.find(m=>m.text.includes("Справочные материалы выбранного романа"))?.text||"",/новая глава/);
    const readyBatch=await gateway.fetch(new Request(url("batch-models"),{headers}),env);
    assert.equal(readyBatch.status,200);
    assert.equal((await readyBatch.json()).model,"claude-opus-5.5:batch");
    const batchRequest={bookId:"test",provider:"bothub",model:"claude-opus-5.5",
      mode:"draft",outputTokenLimit:14000,messages:[
        {role:"system",content:masterPrompt},{role:"user",content:authorPrompt}
      ]};
    const batchStart=await gateway.fetch(new Request(url("batch-start"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify(batchRequest)
    }),env);
    assert.equal(batchStart.status,200);
    assert.equal((await batchStart.json()).batchId,"batch-chapter-test");
    assert.equal(batchInputs.length,1);
    assert.equal(batchInputs[0].body.model,"claude-opus-5.5:batch");
    assert.equal(batchInputs[0].body.stream,false);
    assert.equal(batchInputs[0].body.max_tokens,14000);
    assert.equal(batchInputs[0].body.messages.at(-1).content,authorPrompt);
    assert.ok(batchInputs[0].body.messages.some(m=>m.content===masterPrompt));
    assert.match(batchInputs[0].body.messages.find(m=>m.content.includes("Справочные материалы выбранного романа")).content,/новая глава/);
    const beforeDuplicate=batchInputs.length;
    const duplicate=await gateway.fetch(new Request(url("batch-start"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify(batchRequest)
    }),env);
    assert.equal(duplicate.status,200);
    assert.equal((await duplicate.json()).reused,true);
    assert.equal(batchInputs.length,beforeDuplicate,"Batch idempotency prevents duplicate paid chapters");
    const resultBatch=await gateway.fetch(new Request(url("batch-status?id=batch-chapter-test"),{headers}),env);
    assert.equal(resultBatch.status,200);
    assert.equal((await resultBatch.json()).content,"Готовая глава целиком.");
    const beforeToolCalls=calls.length;
    const toolResponse=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",sourceRevision:refreshed.updatedAt,mode:"canon",
        provider:"bothub",model:"claude-opus-5.5",messages:[{role:"user",content:"Проверить Марту в главе 2"}]})
    }),env);
    assert.equal(toolResponse.status,200);
    assert.match(await toolResponse.text(),/События главы подтверждены/);
    assert.equal(calls.slice(beforeToolCalls).filter(c=>String(c.input).includes("bothub.chat/v1/chat/completions")).length,2);
    const followup=JSON.parse(calls.at(-1).init.body);
    assert.equal(followup.messages.at(-1).role,"tool");
    assert.match(followup.messages.at(-1).content,/новая глава/);
    assert.equal(followup.messages.at(-1).tool_call_id,"call-1");
    const beforeBotHubCalls=calls.length;
    const botRes=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",messages:[{role:"user",content:"Только тест"}],mode:"dialog"})
    }),env);
    assert.equal(botRes.status,200);
    assert.match(await botRes.text(),/OK/);
    assert.equal(calls.slice(beforeBotHubCalls).filter(c=>String(c.input).includes("bothub.chat/v1/chat/completions")).length,1);
    const botCall=calls.at(-1);
    assert.equal(String(botCall.input),"https://openai.bothub.chat/v1/chat/completions");
    assert.equal(botCall.init.headers.Authorization,"Bearer bh-test");
    const bothubPayload=JSON.parse(botCall.init.body);
    assert.equal(bothubPayload.model,"claude-sonnet-5.5");
    assert.equal(bothubPayload.stream,false);
    assert.equal(bothubPayload.tools,undefined,"ordinary chat must not carry 18 MCP tool schemas");
    const opus=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",model:"claude-opus-5.5",messages:[{role:"user",content:"Тест Opus"}]})
    }),env);
    assert.equal(opus.status,200);
    assert.equal(JSON.parse(calls.at(-1).init.body).model,"claude-opus-5.5");
    const beforeInvalid=calls.length;
    const invalidModel=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",model:"https://attacker.example",messages:[{role:"user",content:"Never forward"}]})
    }),env);
    assert.equal(invalidModel.status,400);
    assert.equal(calls.length,beforeInvalid);
    const preflight=await gateway.fetch(new Request(url("preflight?model=claude-sonnet-5.5"),{headers}),env);
    assert.equal(preflight.status,200);
    assert.equal((await preflight.json()).ok,true);
    assert.equal(calls.at(-1).init.headers.Authorization,"Bearer bh-test");
    const apiRes=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"apimira",messages:[{role:"user",content:"Только тест"}]})
    }),env);
    assert.equal(apiRes.status,200);
    assert.equal(String(calls.at(-1).input),"https://apimira.com/v1/chat/completions");
    assert.equal(calls.at(-1).init.headers.Authorization,"Bearer am-test");
    assert.equal(JSON.parse(calls.at(-1).init.body).model,"anthropic/claude-opus-5.5");
    const apiPreflight=await gateway.fetch(new Request(url("preflight?provider=apimira&model=anthropic%2Fclaude-opus-5.5"),{headers}),env);
    assert.equal(apiPreflight.status,200);
    const apimiraInfo=await apiPreflight.json();
    assert.equal(apimiraInfo.ok,true);
    assert.equal(apimiraInfo.balanceUsd,3.45,"free preflight reads ApiMira balance");
    // ApiMira uses the same one-call streamed long-chapter path as BotHub.
    const apimiraChapter=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({bookId:"test",provider:"apimira",mode:"draft",outputTokenLimit:14000,
        messages:[{role:"system",content:masterPrompt},{role:"user",content:authorPrompt}]})
    }),env);
    assert.equal(apimiraChapter.status,200);
    assert.match(await apimiraChapter.text(),/data: \[DONE\]/);
    const apimiraCalls=calls.filter(c=>String(c.input)==="https://apimira.com/v1/chat/completions");
    const apimiraPayload=JSON.parse(apimiraCalls.at(-1).init.body);
    assert.equal(apimiraPayload.stream,true);
    assert.equal(apimiraPayload.max_tokens,14000);
    assert.equal(apimiraPayload.model,"anthropic/claude-opus-5.5");
    assert.equal(apimiraPayload.messages.at(-1).content,authorPrompt);
    assert.ok(apimiraPayload.messages.some(m=>m.content===masterPrompt));
    const income=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",model:"claude-opus-5.5",
        messages:[{role:"user",content:"Проверить доходы"}]})
    }),env);
    assert.equal(income.status,200);
    assert.match(await income.text(),/Проверено: доход 1200 рублей/);
    const beforeWrite=calls.filter(c=>String(c.input)==="https://masterskaya-ai.erichtho-xx.workers.dev/mcp" &&
      JSON.parse(c.init.body).method==="tools/call").length;
    const rejected=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",model:"claude-opus-5.5",
        messages:[{role:"user",content:"Удалить книгу"}]})
    }),env);
    assert.equal(rejected.status,424);
    assert.equal(calls.filter(c=>String(c.input)==="https://masterskaya-ai.erichtho-xx.workers.dev/mcp" &&
      JSON.parse(c.init.body).method==="tools/call").length,beforeWrite);
    // Plain greeting with a selected book must NOT send the full MCP schema.
    const greeting=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"bothub",model:"claude-opus-5.5",
        bookId:"test",mode:"draft",messages:[{role:"user",content:"Привет!"}]})
    }),env);
    assert.equal(greeting.status,200);
    const lastGreetingCall=calls.filter(c=>String(c.input).includes("bothub.chat/v1/chat/completions")).at(-1);
    const greetingPayload=JSON.parse(lastGreetingCall.init.body);
    assert.equal(greetingPayload.tools,undefined);
    assert.equal(greetingPayload.max_tokens,128,"a greeting must not request a 14k chapter");
    assert.equal(greetingPayload.stream,false,"greeting is not a literary draft");
    assert.deepEqual(greetingPayload.messages.filter(m=>m.role==="user"),[{role:"user",content:"Привет!"}]);
    assert.ok(!greetingPayload.messages.some(m=>String(m.content).includes("Справочные материалы выбранного романа")));
    const mcpList=await gateway.fetch(new Request(url("mcp-tools"),{headers}),env);
    assert.equal(mcpList.status,200);
    const mcpData=await mcpList.json();
    assert.equal(mcpData.toolCount,4);
    assert.ok(mcpData.tools.includes("get_income_overview"));
    assert.ok(mcpData.tools.includes("get_direct_live"));
    assert.ok(!mcpData.tools.includes("delete_book"));
    {
    const lachugaEnv={...env,FREITAG_PROVIDER_GATEWAY:"1",LACHUGA_API_KEY:"lachuga-test",LACHUGA_ORDER_ID:"order-test"};
    const paidLachuga=()=>calls.filter(c=>["https://lachuga.shop/api/llm/v1/chat/completions","https://lachuga.shop/api/llm/v1/messages"].includes(String(c.input))).length;
    const freeCheck=await gateway.fetch(new Request(url("preflight?provider=lachuga&model=deepseek-v4-pro-0813"),{headers}),lachugaEnv);
    assert.equal(freeCheck.status,200);
    const account=await freeCheck.json();
    assert.equal(account.remainingTokens,100000000);
    assert.equal(account.ok,true);
    assert.equal(paidLachuga(),0);
    const payload={provider:"lachuga",model:"deepseek-v4-pro-0813",freitagContext:true,mode:"dialog",messages:[{role:"user",content:"Привет!"}]};
    const request=(route,body)=>gateway.fetch(new Request(url(route),{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)}),lachugaEnv);
    assert.equal((await request("chat",payload)).status,409);
    assert.equal((await request("quote",{...payload,model:"unlisted"})).status,400);
    const quote=await request("quote",payload);
    assert.equal(quote.status,200);
    const estimate=await quote.json();
    assert.equal(estimate.ready,true);
    assert.equal(estimate.estimateRub,undefined);
    assert.equal(paidLachuga(),0);
    assert.equal((await request("chat",{...payload,contextQuote:estimate.fingerprint,messages:[{role:"user",content:"Изменено"}]})).status,409);
    assert.equal(paidLachuga(),0);
    const result=await request("chat",{...payload,contextQuote:estimate.fingerprint});
    assert.equal(result.status,200);
    assert.match(await result.text(),/data: \[DONE\]/);
    assert.equal(paidLachuga(),1);
    assert.deepEqual(account.models,LACHUGA_MODELS);
    const fast={...payload,deepseekFast:true,messages:[{role:"user",content:"fixture fast chat"}]};
    const beforeFast=paidLachuga();
    const fastQuote=await (await request("quote",fast)).json();
    assert.equal(fastQuote.ready,true);
    assert.equal(paidLachuga(),beforeFast);
    assert.equal((await request("chat",{...fast,deepseekFast:false,contextQuote:fastQuote.fingerprint})).status,409);
    assert.equal((await request("quote",{...fast,model:"claude-opus-5-5"})).status,400);
    assert.equal((await request("quote",{...fast,mode:"draft",outputTokenLimit:14000})).status,400);
    assert.equal(paidLachuga(),beforeFast);
    const fastResult=await request("chat",{...fast,contextQuote:fastQuote.fingerprint});
    assert.equal(fastResult.status,200);
    assert.match(await fastResult.text(),/data: \[DONE\]/);
    assert.equal(paidLachuga(),beforeFast+1);
    const timeout={...payload,messages:[{role:"user",content:"fixture timeout"}]};
    const timeoutQuote=await (await request("quote",timeout)).json();
    const timedOut=await request("chat",{...timeout,contextQuote:timeoutQuote.fingerprint});
    assert.equal(timedOut.status,502);
    const timeoutError=await timedOut.json();
    assert.equal(timeoutError.upstreamStatus,504);
    assert.match(timeoutError.error,/автоматического повтора нет/);
    assert.doesNotMatch(timeoutError.error,/private upstream detail/);
    assert.equal(paidLachuga(),beforeFast+2);
    for(const model of LACHUGA_MODELS){
      for(const mode of ["dialog","draft"]){
        const body={...payload,model,mode,messages:[{role:"user",content:mode==="draft"?"Напиши главу.":"Расскажи о себе."}],...(mode==="draft"?{outputTokenLimit:14000}:{})};
        const before=paidLachuga();
        const q=await request("quote",body);
        assert.equal(q.status,200,model+" "+mode);
        const info=await q.json();
        assert.equal(info.outputTokenLimit,mode==="draft"?14000:8192);
        assert.equal(paidLachuga(),before);
        const result=await request("chat",{...body,contextQuote:info.fingerprint});
        assert.equal(result.status,200,model+" "+mode);
        assert.match(await result.text(),/data: \[DONE\]/);
        assert.equal(paidLachuga(),before+1);
      }
    }
    const largePrompt=("Мы пишем главу 23. "+ "Текст задания. ".repeat(4000)).slice(0,41703);
    const large={...payload,model:"claude-opus-5-5",mode:"draft",reasoningEffort:"high",outputTokenLimit:32000,messages:[
      {role:"system",content:"М".repeat(26000)},{role:"system",content:"К".repeat(35000)},{role:"user",content:largePrompt}
    ]};
    const beforeLarge=paidLachuga();
    const largeQuote=await (await request("quote",large)).json();
    assert.equal(largeQuote.ready,true);
    assert.equal(paidLachuga(),beforeLarge);
    assert.equal((await request("chat",{...large,reasoningEffort:"medium",contextQuote:largeQuote.fingerprint})).status,409);
    assert.equal(paidLachuga(),beforeLarge);
    const largeAnswer=await request("chat",{...large,contextQuote:largeQuote.fingerprint});
    assert.equal(largeAnswer.status,200);
    const stream=await largeAnswer.text();
    assert.match(stream,/Глава целиком/);
    assert.match(stream,/data: \[DONE\]/);
    assert.doesNotMatch(stream,/private reasoning/);
    assert.match(stream,/"model":"claude-opus-5-5-fixture"/);
    assert.match(stream,/"reasoning_observed":true/);
    assert.equal(paidLachuga(),beforeLarge+1);
    const invalidContext={...payload,model:"claude-opus-5-5",messages:[{role:"user",content:"fixture invalid context"}]};
    const invalidQuote=await (await request("quote",invalidContext)).json();
    const rejected=await request("chat",{...invalidContext,contextQuote:invalidQuote.fingerprint});
    assert.equal(rejected.status,400);
    const err=await rejected.json();
    assert.match(err.error,/превышении контекста/);
    assert.doesNotMatch(err.error,/PRIVATE-MANUSCRIPT/);
    assert.equal(paidLachuga(),beforeLarge+2);
    }
    const beforeProviderInvalid=calls.length;
    const invalid=await gateway.fetch(new Request(url("chat"),{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({provider:"https://attacker.example",messages:[{role:"user",content:"Never forward"}]})
    }),env);
    assert.equal(invalid.status,400);
    assert.equal(calls.length,beforeProviderInvalid);
  } finally {globalThis.fetch=original;}
});

test("health reports API configurations separately, without paid requests",async()=>{
  const env={OWNER_UID:"owner",BOTHUB_API_KEY:"bh-test"};
  const res=await gateway.fetch(new Request(url("health"),{headers:{Origin:ORIGIN}}),env);
  const data=await res.json();
  assert.equal(data.configured,false);
  assert.equal(data.bothubConfigured,true);
  assert.deepEqual(data.availableProviders,{modelproxy:false,bothub:true,apimira:false,lachuga:false});
  const configured=await gateway.fetch(new Request(url("health"),{headers:{Origin:ORIGIN}}),{...env,LACHUGA_API_KEY:"test",LACHUGA_ORDER_ID:"test-order"});
  assert.equal((await configured.json()).availableProviders.lachuga,true);
});

test("browser and Pages bridge preserve authenticated provider routing and optional refresh",async()=>{
  const app=await readFile(new URL("../ai/app.js",import.meta.url),"utf8");
  const pages=await readFile(new URL("../functions/api/freitag/[route].js",import.meta.url),"utf8");
  assert.match(app,/await master\.idToken\(\)/);
  assert.match(app,/modelproxyMessages\(\{\.\.\.c,compactBotHub:true\}\)/);
  assert.match(app,/if\(a==="sync-current-book"\)/);
  assert.match(app,/refreshLinkedBook\(\{/);
  assert.match(app,/sourceRevision/);
  assert.match(pages,/route === "snapshot"/);
  assert.match(pages,/route === "preflight"/);
  assert.match(pages,/route === "refresh-book"/);
  assert.match(pages,/route === "mcp-tools"/);
  assert.match(app,/activeBotHubModel/);
});

test("MCP does not impose hidden editorial persona or special chapter rules",async()=>{
  const worker=await readFile(new URL("../proxy/freitag-modelproxy-worker.js",import.meta.url),"utf8");
  assert.doesNotMatch(worker,/const editorialStyle=/);
  assert.doesNotMatch(worker,/Не превращай диалог в протокол проверки/);
  assert.doesNotMatch(worker,/При совпадении названий глав с разными порядковыми индексами/);
  assert.match(worker,/tool_choice:"auto"/);
  assert.match(worker,/await mcpCallTool\(env,call\.function\.name,args\)/);
});


test("book project uses the exact large master instruction and verbatim long chapter prompt",async()=>{
  const [app,worker]=await Promise.all([
    readFile(new URL("../ai/app.js",import.meta.url),"utf8"),
    readFile(new URL("../proxy/freitag-modelproxy-worker.js",import.meta.url),"utf8")
  ]);
  const source=app.slice(app.indexOf("function modelproxyMessages("),app.indexOf("function buildMessages(c){"));
  const masterPrompt="Мастер-промпт с правилами. ".repeat(1450);
  const chapterPrompt="Глава 14 — текст и поток событий. ".repeat(1450);
  assert.ok(masterPrompt.length>26000);
  assert.ok(chapterPrompt.length>40000);
  const fn=Function("project","state","userInstruction","memoryForProject","usableReply","chapterCues",source+"\nreturn modelproxyMessages;")(
    ()=>({id:"book-1",instruction:masterPrompt,voice:"",canon:"",scene:""}),
    {settings:{globalInstruction:""},feedback:[]},
    v=>String(v||""),
    ()=>"",usableReply,chapterCues
  );
  const out=fn({projectId:"book-1",messages:[{role:"user",content:chapterPrompt}]});
  assert.deepEqual(out,[
    {role:"system",content:masterPrompt},
    {role:"user",content:chapterPrompt}
  ]);
  // Retrying a timed-out chapter should NOT duplicate the expensive prompt.
  const retried=fn({projectId:"book-1",messages:[
    {role:"user",content:chapterPrompt},
    {role:"assistant",content:"Ошибка Claude: HTTP 502: BotHub вернул HTTP 524."},
    {role:"user",content:chapterPrompt}
  ]});
  assert.deepEqual(retried,[
    {role:"system",content:masterPrompt},
    {role:"user",content:chapterPrompt}
  ]);
  assert.match(app,/p\.instruction=String\(fd\.get\("instruction"\)\|\|""\);/);
  assert.doesNotMatch(source,/slice\(0,26000\)|slice\(0,20000\)|slice\(0,6000\)/);
  assert.match(app,/if\(c\.projectId && !c\.mode\) c\.mode="draft"/);
  assert.match(app,/outputTokenLimit:effectiveMode==="draft"/);
  assert.match(worker,/CHAPTER_LIMITS\.includes\(requestedDraftLimit\)/);
  assert.match(worker,/maxTokens=lachugaDialog\?8192:greeting\?128:isDraft\?requestedDraftLimit/);
  assert.match(worker,/if\(providerId!=="lachuga" && !input.freitagContext && useMcp && !isDraft && !separateGateway && !estimateOnly\)/);
});


test("ordinary book greetings stay cheap; genuine chapters retain large prompts", async()=>{
  const [app,worker]=await Promise.all([
    readFile(new URL("../ai/app.js",import.meta.url),"utf8"),
    readFile(new URL("../proxy/freitag-modelproxy-worker.js",import.meta.url),"utf8")
  ]);
  assert.match(app,/const lightweight=isSimpleGreeting\(msg\)/);
  assert.match(app,/lightweight\|\|business\?questionMessages:modelproxyMessages\(/);
  assert.match(app,/const bookId=lightweight\?null:/);
  assert.match(worker,/if\(input.bookId&&!greeting/);
  assert.match(worker,/const maxTokens=lachugaDialog\?8192:greeting\?128:/);
  assert.match(app,/void save\(\)/);
  assert.deepEqual(CHAPTER_LIMITS,[4500,9000,14000,20000,32000]);
});
