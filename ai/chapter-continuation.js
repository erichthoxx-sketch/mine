// Keep the full original assignment and every paid fragment when resuming.
export const CONTINUE_CHAPTER="Продолжи главу с места обрыва.";
const legacyService=/\n\n\[(?:Генерация не завершена:|Достигнут лимит ответа:|Ответ остановлен\.|Ошибка (?:Claude|Ollama):)[\s\S]*\]\s*$/u;
export function chapterExportText(message={}){
  if(typeof message.chapterText==="string")return message.chapterText;
  const text=String(message.content||"");
  return message.incomplete||message.delivery?.finishReason==="length"?text.replace(legacyService,""):text;
}
function tailBoundary(paid){
  const text=paid.trimEnd();
  if(/[.!?…][»”"')\]]*$/u.test(text))return {prefix:text+"\n\n",tail:""};
  let offset=0;
  for(const match of text.matchAll(/(?:[.!?…][»”"')\]]*\s+|\n[ \t]*\n[ \t]*)/gu))offset=match.index+match[0].length;
  return {prefix:text.slice(0,offset),tail:text.slice(offset)};
}
export function chapterContinuation(messages=[],task=""){
  const cmd=String(task).trim();
  if(cmd!==CONTINUE_CHAPTER&&!/^(?:продолжи|продолжай|допиши)(?:\s+(?:главу|текст|сцену|с места обрыва|с того места,? где остановил(?:ась|ся)|до конца|дальше)){0,4}[.!?\s]*$/iu.test(cmd))return null;
  const last=messages.at(-1);
  if(last?.role!=="assistant"||!(last.incomplete||last.delivery?.finishReason==="length"||last.receiving)||last.apiProvider==null&&!last.delivery)return null;
  const paid=chapterExportText(last);
  if(!paid.trim()||last.noText&&!last.chapterText)return null;
  const rootIndex=Number.isInteger(last.chapterRoot)?last.chapterRoot:messages.findLastIndex(m=>m.role==="user");
  const root=messages[rootIndex];
  if(root?.role!=="user"||!root.content?.trim())return null;
  const {prefix,tail}=tailBoundary(paid);
  const request=root.content+"\n\n--- ПРОДОЛЖЕНИЕ ТОГО ЖЕ ЗАДАНИЯ ---\n"+
    "Ниже полностью сохранён уже оплаченный текст этой же главы. Это не новое задание и не пример стиля. Не меняй канон, POV, хронологию, сюжетный план, голос и исходную задачу. Не повторяй написанное, не начинай главу заново.\n\n"+
    paid+"\n\n--- КОНЕЦ СОХРАНЁННОГО ФРАГМЕНТА ---\n"+
    (tail?"Последний фрагмент оборван. Начни с восстановления только этой незавершённой фразы/абзаца: «"+tail+"». Затем закончи оставшуюся часть главы. Весь завершённый текст до этой точки не повторяй.":"Начни со следующего предложения после последнего сохранённого. Закончи оставшуюся часть главы.")+
    "\nВерни только художественный текст продолжения, без пояснений, заголовка главы и повторов.";
  return {rootIndex,prompt:root.content,paid,prefix,tail,request,receipt:root.contextReceipt?.book};
}
export function joinChapter(continuation,fragment){
  const next=String(fragment||"").trimStart();
  if(!next.trim())return continuation.paid;
  return continuation.prefix+next;
}
