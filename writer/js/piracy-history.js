// A factual, user-entered journal. These entries are not proof of copyright
// infringement or authorization to send anything. Legacy workflow fields stay intact.
export const HISTORY_TYPES = {sent:'Отправлено обращение', reply:'Получен ответ', check:'Результат проверки'};
export const HISTORY_CHANNELS = {site:'сайту', host:'хостингу', search:'в поисковики', litnet:'Литнету', other:'другому получателю', page:'проверка страницы'};
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
const cleanDate = value => {
  const day=String(value||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const ms=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day?day:'';
};
export function historyEntry(raw, today) {
  const type=String(raw?.type||''), channel=String(raw?.channel||''), day=cleanDate(raw?.day), note=String(raw?.note||'').trim();
  if(!own(HISTORY_TYPES,type)||!own(HISTORY_CHANNELS,channel)||!day||!cleanDate(today)||day>today||note.length>1000) return null;
  if(type==='check' ? channel!=='page' : channel==='page') return null;
  if(!note&&type!=='sent') return null;
  return {type,channel,day,note};
}
export function historyOf(f) {
  const explicit=Array.isArray(f?.contactHistory)?f.contactHistory.map(e=>historyEntry(e,'9999-12-31')).filter(Boolean):[];
  return [...explicit].sort((a,b)=>b.day.localeCompare(a.day));
}
export function hasRecordedContact(f, channel) {
  return historyOf(f).some(e=>e.type==='sent'&&(!channel||e.channel===channel));
}
export function hasRecordedReply(f) { return historyOf(f).some(e=>e.type==='reply'); }
export function historyReview(f) { return hasRecordedContact(f)||hasRecordedReply(f); }
export function legacyHistory(f) {
  return [['sentAt','site'],['hostAt','host'],['searchAt','search'],['litnetAt','litnet']].map(([key,channel])=>({type:'sent',channel,day:cleanDate(String(f?.[key]||'').slice(0,10)),note:'Отметка прежней цепочки обращений'})).filter(e=>e.day&&!historyOf(f).some(x=>x.type==='sent'&&x.channel===e.channel&&x.day===e.day));
}
