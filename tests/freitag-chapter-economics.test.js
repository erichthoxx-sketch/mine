import test from "node:test";
import assert from "node:assert/strict";
import {chapterEconomics, expensesHtml, expenseReport, restoreExpenses} from "../ai/expenses.js";
const at="2026-12-01T10:00:00Z";
const user={role:"user",content:"Тест главы",contextReceipt:{mode:"Написать сцену"}};
const answer=(id,extra={})=>({role:"assistant",apiProvider:"apimira",provider:"Claude Opus 5.5",expenseId:id,apiAccepted:true,at,content:"Тест.",...extra});
const stop={finishReason:"stop",target:18000,characters:18500};
const chat={id:"a",projectId:"book",messages:[user,answer("1",{incomplete:true,apimiraCostUsd:.3,delivery:{finishReason:"length",target:18000,characters:11000}}),{role:"user",content:"Продолжи",chapterRoot:0},answer("2",{chapterRoot:0,apimiraCostUsd:.2,delivery:stop}),user,answer("3",{apimiraCostUsd:.4,delivery:{...stop,characters:15000}}),user,answer("4",{delivery:stop})]};
const rows=restoreExpenses({expenses:[],chats:[chat],projects:[]});
test("cost of a completed task includes its continuation; unknown charges and short drafts are not averaged",()=>{
 const r=chapterEconomics([chat],rows),b=r.groups[0];
 assert.equal(b.tasks,3);assert.equal(b.calls,4);assert.equal(b.atTarget,2);assert.equal(b.short,1);assert.equal(b.pending,1);
 assert.equal(b.targetCosts.USD,.5);assert.equal(b.targetCounts.USD,1);assert.equal(b.totals.USD,.9);
});
test("partial filter must not claim total task cost",()=>{
 const r=chapterEconomics([chat],rows,rows.filter(x=>x.id==="2"));
 assert.equal(r.groups.length,0);assert.equal(r.excluded,1);
});
test("mixed providers and currencies never create a fabricated single average",()=>{
 const c={...chat,messages:[...chat.messages.slice(0,3),answer("2",{apiProvider:"bothub",provider:"Claude Sonnet 5.5",chapterRoot:0,bothubCostRub:12,delivery:stop})]};
 const r=chapterEconomics([c],restoreExpenses({expenses:[],chats:[c],projects:[]})).groups[0];
 assert.equal(r.models.length,2);assert.deepEqual(r.totals,{USD:.3,RUB:12});assert.deepEqual(r.targetCosts,{});
});
test("the expenses view shows chapter economics only when matched tasks exist",()=>{
 const filters={period:"all",project:"",provider:"",unit:"USD"},r=expenseReport(rows,filters);
 const html=expensesHtml(r,filters,{esc:String,projects:[],chats:new Set(),providers:{apimira:"ApiMira"},chapterReport:chapterEconomics([chat],rows,r.rows)});
 assert.match(html,/Экономика написания глав/);assert.match(html,/вызовов 4/);assert.match(html,/Достижение объёма не означает литературного качества/);
});

test("background chapter receipts are matched by job ID rather than the nearest user message",()=>{
 const c={id:"bg",messages:[{...user,jobId:"one"},{...user,jobId:"two"},answer("bg1",{jobId:"one",apimiraCostUsd:.3,delivery:stop}),answer("bg2",{jobId:"two",apimiraCostUsd:.2,delivery:stop})]};
 const r=chapterEconomics([c],restoreExpenses({expenses:[],chats:[c],projects:[]})).groups[0];
 assert.equal(r.tasks,2);assert.equal(r.atTarget,2);assert.equal(r.targetCounts.USD,2);assert.equal(r.targetCosts.USD,.5);
});
test("background answer without a unique matching prompt is not attached to an unrelated task",()=>{
 const c={id:"bg",messages:[user,answer("bg1",{jobId:"missing",apimiraCostUsd:.3,delivery:stop})]};
 assert.equal(chapterEconomics([c],restoreExpenses({expenses:[],chats:[c],projects:[]})).groups.length,0);
});
