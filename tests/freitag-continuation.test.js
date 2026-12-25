import test from 'node:test';
import assert from 'node:assert/strict';
import {chapterContinuation,chapterExportText,joinChapter,CONTINUE_CHAPTER} from '../ai/chapter-continuation.js';
const prompt="Пишем главу 21. "+("Канон, исходный план и условия. ".repeat(1200));
const paid="Начало главы.\n\n"+("Сохранённая проза. ".repeat(700))+"\n\n— Я от тебя со вчераш";
const messages=[{role:"user",content:prompt,contextReceipt:{book:{scope:"full",updatedAt:"2026-12-01T08:00:00Z"}}},{role:"assistant",apiProvider:"apimira",content:paid+"\n\n[Генерация не завершена: достигнут лимит длины ответа. Уже полученный текст сохранен. Не отправляй запрос повторно автоматически.]",incomplete:true,delivery:{finishReason:"length"}}];
test('Продолжение сохраняет полный мастер-промпт главы и весь оплаченный фрагмент',()=>{
 const c=chapterContinuation(messages,CONTINUE_CHAPTER);assert.ok(c);assert.ok(c.request.startsWith(prompt));assert.ok(c.request.includes(paid));assert.equal(c.paid,paid);assert.equal(c.tail,"— Я от тебя со вчераш");assert.equal(c.receipt.scope,"full");assert.ok(c.request.length>40000);assert.doesNotMatch(c.request,/Генерация не завершена:/);
 const full=joinChapter(c,"— Я от тебя со вчерашнего вечера не отхожу.\n\nФинал.");assert.equal(full,paid.replace("— Я от тебя со вчераш","— Я от тебя со вчерашнего вечера не отхожу.\n\nФинал."));assert.equal(chapterExportText({chapterText:full,content:"Финал."}),full);
});
test('Второй обрыв продолжает всю главу, а не последний новый запрос',()=>{
 const c=chapterContinuation(messages,"продолжай");const saved=joinChapter(c,"— Я от тебя со вчерашнего вечера не отхожу.\n\nОна потя");
 const next=chapterContinuation([...messages,{role:"user",content:CONTINUE_CHAPTER},{role:"assistant",apiProvider:"apimira",incomplete:true,chapterRoot:0,chapterText:saved,content:"Она потя"}],"допиши главу");
 assert.equal(next.prompt,prompt);assert.equal(next.paid,saved);assert.equal(next.tail,"Она потя");assert.equal(joinChapter(next,""),saved);
});
test('Новый самостоятельный запрос не превращается в продолжение, завершенный ответ не возобновляется',()=>{
 assert.equal(chapterContinuation(messages,"Напиши новую главу 22."),null);
 assert.equal(chapterContinuation([{role:"user",content:prompt},{role:"assistant",apiProvider:"apimira",content:"Конец.",delivery:{finishReason:"stop"}}],"продолжай"),null);
});
