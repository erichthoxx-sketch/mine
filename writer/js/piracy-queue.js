import { historyOf, historyReview, HISTORY_CHANNELS } from './piracy-history.js';
// Display-only queue facts. Never use these labels or dates to authorize claims.
import { nextStep } from './piracy.js';
import { claimAllowed, evidencePriority, evidenceLabel, groupEvidence, caseGroup, publicEvidenceUrl } from './piracy-evidence.js';
const closed = f => ['gone','skip'].includes(f.status);
const stamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';
const date = value => stamp(value).slice(0,10);
const plusDays = (value, n) => new Date(Date.parse(value)+n*864e5).toISOString().slice(0,10);
export function queueFacts(f, today) {
  const valid = claimAllowed(f), owner = valid && !!stamp(f.ownerEvidence?.at);
  const proof = f.status==='gone' ? 'gone' : f.status==='skip' ? 'skip' :
    owner && f.ownerEvidence.kind==='full' ? 'full' :
    owner && f.ownerEvidence.kind==='paid' ? 'paid' :
    ['full_hint','paid_hint'].includes(f.evidence?.allegation) ? 'likely' : 'unknown';
  const label = {gone:'Отмечено удаленным',skip:'Исключено владельцем',full:'Полная копия · подтверждена владельцем',paid:evidencePriority(f,Date.parse(today+'T23:59:59Z'))===0?'Свежая платная глава · подтверждена владельцем':'Платная глава · подтверждена владельцем',likely:'Вероятная копия · '+evidenceLabel(f),unknown:valid?'Прежняя запись · объем не подтвержден':'Содержимое не проверено'}[proof];
  const journal = historyOf(f);
  const last = [...[['sentAt','сайту'],['hostAt','хостингу'],['searchAt','в поисковики'],['litnetAt','Литнету']]
    .map(([k,to])=>({at:stamp(f[k]),to})).filter(x=>x.at), ...journal.filter(e=>e.type==='sent').map(e=>({at:e.day,to:HISTORY_CHANNELS[e.channel]}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0] || null;
  const reply=journal.find(e=>e.type==='reply')||null, manualCheck=journal.find(e=>e.type==='check')||null;
  let step;
  try { step = nextStep(f,today); } catch { step = null; }
  const dateKnown = (f.status==='sent' ? !!stamp(f.sentAt) : f.status==='host' ? !!stamp(f.hostAt) : true) && !!(step||closed(f));
  const responseDue = !closed(f) && valid && ['host','search'].includes(step?.k) && dateKnown ? step.due : '';
  const eligible = (['skip','sent','host','search'].includes(f.status)||(f.status==='new'&&historyReview(f))) && !!publicEvidenceUrl(f.url);
  const attempt = stamp(f.checkAttemptAt||f.skipCheckAt||f.checkedAt);
  const recheckFrom = eligible && attempt ? plusDays(attempt,3) : '';
  const overdue = !!responseDue && responseDue < today;
  const rank = closed(f) ? 20 : overdue ? 0 : owner && proof==='paid' && evidencePriority(f,Date.parse(today+'T23:59:59Z'))===0 ? 1 :
    proof==='full' ? 2 : proof==='paid' ? 3 : f.goneMaybe ? 4 : proof==='likely' ? 5 : 6;
  return {proof,label,last,reply,manualCheck,historyReview:historyReview(f),responseDue,dateKnown,overdue,rank,eligible,recheckFrom,
    checkAt:date(f.checkAttemptAt||f.checkedAt), checkState:f.checkState||'', needsReview:!closed(f)&&!owner, closed:closed(f)};
}
export const QUEUE_FILTERS = [
  ['active','Все активные'],['urgent','Просрочено'],['confirmed','Подтверждено'],['review','На проверку'],
  ['uncheckable','Не удалось проверить'],['contacted','Обращения отмечены'],['gone','Удалено'],['skip','Исключено'],['all','Все адреса']
];
export function queueGroups(rows, today, {filter='active',book=''}={}) {
  const facts = new Map(rows.map(f=>[f,queueFacts(f,today)]));
  const visible = rows.filter(f=>{
    if(book && f.bookId!==book)return false;
    const q=facts.get(f);
    if(filter==='all')return true;
    if(filter==='gone'||filter==='skip')return q.proof===filter;
    if(q.closed)return false;
    return filter==='urgent'?q.overdue:filter==='confirmed'?['full','paid'].includes(q.proof):
      filter==='review'?q.needsReview:filter==='contacted'?!!q.last||!!q.reply:filter==='uncheckable'?['uncheckable','not-observed'].includes(q.checkState):true;
  });
  const sort=(a,b)=>facts.get(a).rank-facts.get(b).rank||(b.foundAt||'').localeCompare(a.foundAt||'');
  const total=new Map(groupEvidence(rows).map(g=>[caseGroup(g[0]),g.length]));
  return groupEvidence([...visible].sort(sort)).map(group=>({rows:group,total:total.get(caseGroup(group[0]))||group.length}));
}
