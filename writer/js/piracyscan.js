import { historyReview } from './piracy-history.js';
// «Защита от пиратов»: работа с сетью. Всё бесплатно и без ключей: выдачу поисковиков и страницы читает общедоступная
// «читалка» r.jina.ai (браузер сам чужой сайт открыть не может), почту хостинга дают открытые сведения RDAP и dns.google.
// Раз в сутки при открытой Мастерской (autoPiracy) или по кнопке. Найденное — коллекция w_piracy, служебное — settings.piracy.
import { searchQueries, ENGINES, parseResults, judge, findId, hostOf, rdapInfo, isCloudflare, isProxyNetwork, isLegit, plainTitle } from './piracy.js';
import { activeCue, cueQuery, cueMatch } from './piracy-public-cue.js';
import { exactEvidenceKey, publicEvidenceUrl, makeEvidence, mergeObservation } from './piracy-evidence.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP = 3500; // читалка без ключа пускает ~20 запросов в минуту
// 16.11.2026: 5 запросов на книгу × 2 поисковика за раз — читалка стала отвечать 401 и обрывать связь. Браузер за день берёт 2 запроса книги
// по кругу (за 3 дня — все 5), как было до расширения; полный набор каждую ночь — у Яндекса в сервисе писем
export function dayQueries(qs, day = Math.floor(Date.now() / 864e5), per = 2) {
  if (qs.length <= per) return qs;
  return Array.from({ length: per }, (_, i) => qs[(day * per + i) % qs.length]);
}
export const scanState = { busy: false, step: '', err: '' };

async function read(url, { timeout = 30000 } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch('https://r.jina.ai/' + url, { signal: ctl.signal, credentials:'omit', redirect:'error' });
    if (r.status === 429) { const e = new Error('слишком часто'); e.limit = true; throw e; }
    if (!r.ok) throw new Error('страница не открылась (' + r.status + ')');
    const reader=r.body?.getReader();
    if(!reader)return ''; // no unbounded fallback
    const decoder=new TextDecoder();let size=0,text='';
    while(size<2000000){const {done,value}=await reader.read();if(done)break;const room=2000000-size;size+=value.length;text+=decoder.decode(value.subarray(0,room),{stream:true});}
    if(size>=2000000)void reader.cancel().catch(()=>{});
    return text+decoder.decode();
  } finally { clearTimeout(t); }
}
// один запрос → результаты. Startpage (выдача Google) и DuckDuckGo находят разное — берём оба; Brave — если оба молчат
async function search(q,{allowSparse=false}={}) {
  const res = [], names = [];
  let last;
  for (const [name, mk] of ENGINES) {
    if (name === 'Brave' && names.length) break;
    try {
      const r = parseResults(await read(mk(q)));
      if (r.length >= 3 || (allowSparse && r.length > 0)) { res.push(...r); names.push(name); }
    } catch (e) { last = e; if (e.limit) throw e; }
    await sleep(GAP);
  }
  if (!names.length && last) throw last;
  return { name: names.join(' + '), res };
}

// Проверить книги: новые находки → w_piracy; заодно — живы ли страницы, которым уже писали
export async function scan(app, { onStep } = {}) {
  if (scanState.busy) return null;
  scanState.busy = true; scanState.err = '';
  const say = (t) => { scanState.step = t; onStep?.(t); };
  const c = app.ctx(), s = c.settings, cfg = s.piracy || {}, author = s.pseudonym || '';
  const books = (c.wbooks || c.data.w_books || []).filter((b) => b.title && b.status !== 'idea');
  const known = new Map((c.data.w_piracy || []).map((f) => [f.id, f]));
  const identities=new Map([...known.values()].map(f=>[`${f.bookId}|${exactEvidenceKey(f.url)}`,f]));
  const seen=new Set();
  const ignore = []; // прежний список «не пиратов» по сайтам больше не используется — прячутся отдельные страницы (status: 'skip')
  let added = 0, engine = '', done = 0;
  try {
    for (const b of books) {
      say(`Ищу «${plainTitle(b.title)}»… ${++done} из ${books.length}`);
      for (const q of dayQueries(searchQueries(b.title, author))) {
        const { name, res } = await search(q);
        engine = name || engine;
        for (const r of res) {
          const hit = judge(r, b.title, author, ignore);
          if (!hit) continue;
          const e=makeEvidence(hit,{source:name,original:b.direct?.link||''});
          if(!e)continue;
          const key=`${b.id}|${exactEvidenceKey(e.url)}`;
          if(seen.has(key))continue;seen.add(key);
          const f=identities.get(key);
          if(f){
            if(f.evidence?.allegation===e.allegation&&Date.now()-Date.parse(f.checkedAt||f.foundAt||0)<3*864e5)continue;
            const update=mergeObservation(f,e,name);
            identities.set(key,update);
            await app.store.patch('w_piracy',f.id,{evidence:update.evidence,checkedAt:update.checkedAt,...(update.status!==f.status?{status:update.status,sure:update.sure,back:update.back,ownerEvidence:update.ownerEvidence,goneMaybe:update.goneMaybe,why:update.why}:{})});
            continue;
          }
          if(added>=60)continue;
          // One URL per book; possession or licence is never inferred from a search result.
          const n={id:findId(e.url+'|'+b.id),url:e.url,host:hit.host,bookId:b.id,title:plainTitle(b.title),why:'Найдено в поиске; нужна проверка владельцем.',sure:false,status:'new',foundAt:e.at,checkedAt:e.at,evidence:e};
          identities.set(key,n);await app.store.put('w_piracy',n);added++;
        }
      }
    }
    // Absence from search is not proof of removal; keep independent per-URL action state.
    // Recheck automatically only by exact same URL in later bounded search results.
    const attemptAt=new Date().toISOString();
    for(const f of [...known.values()].filter(x=>['sent','host','search'].includes(x.status)||(x.status==='new'&&historyReview(x))).slice(0,8)){
      if(seen.has(`${f.bookId}|${exactEvidenceKey(f.url)}`))continue;
      if(Date.now()-Date.parse(f.checkAttemptAt||0)<3*864e5)continue;
      const latest=(app.ctx().data.w_piracy||[]).find(x=>x.id===f.id)||f;
      await app.store.patch('w_piracy',latest.id,{checkAttemptAt:attemptAt,checkState:'not-observed'});
    }
  } catch (e) { scanState.err = e.limit || /failed to fetch|load failed|networkerror|страница не открылась \((401|403)\)/i.test(e.message) ? 'Поиск попросил паузу — продолжу при следующей проверке' : (e.name === 'AbortError' ? 'Поиск не ответил' : e.message); } // 401/403 и обрыв без ответа — читалка устала от запросов (16.11.2026 после 5 запросов на книгу), это не ошибка владелицы
  scanState.busy = false; say('');
  await app.store.saveSettings({ piracy: { ...(app.ctx().settings.piracy || {}), at: new Date().toISOString(), engine, added, err: scanState.err, books: books.length } });
  return { added, err: scanState.err };
}
// Почты сайта, хостинга и регистратора домена (для письма). Сохраняются в находке, чтобы не искать дважды
async function json(url) {
  try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* запасной путь ниже */ }
  try { const t = await read(url, { timeout: 20000 }); const i = t.indexOf('{'); return i >= 0 ? JSON.parse(t.slice(i, t.lastIndexOf('}') + 1)) : null; } catch { return null; }
}
export function registeredDomain(host = '') {
  const parts = String(host).toLowerCase().split('.').filter(Boolean);
  const multi = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.jp', 'com.br', 'com.tr', 'com.ua', 'co.nz']);
  const suffix = parts.slice(-2).join('.');
  return parts.slice(-(multi.has(suffix) ? 3 : 2)).join('.');
}
export async function findContacts(f) {
  const valid=publicEvidenceUrl(f.url);
  if(!valid)throw Error('Для проверки нужен обычный публичный адрес.');
  const host=hostOf(valid),root=registeredDomain(host);
  const out = { v: 2, site: [], host: [], hostName: '', hostSource: 'ip-rdap', ip: '',
    reg: [], regName: '', cf: false, proxy: false, at: new Date().toISOString() };
  // Don't follow alleged-copy URLs or contact paths. Keep only the contact the owner already checked.
  out.site=[...new Set((f.contacts?.site||[]).filter(x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))].slice(0,3);
  // хостинг: адрес сервера → чья это сеть и куда жаловаться
  const dns = await json('https://dns.google/resolve?name=' + encodeURIComponent(host) + '&type=A');
  const ipv4 = (dns?.Answer || []).map((a) => a.data).find((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d || ''));
  const dns6 = !ipv4 ? await json('https://dns.google/resolve?name=' + encodeURIComponent(host) + '&type=AAAA') : null;
  const ipv6 = (dns6?.Answer || []).map((a) => a.data).find((d) => /^[0-9a-f:]+$/i.test(d || '') && String(d).includes(':'));
  const ip = ipv4 || ipv6;
  if (ip) {
    out.ip = ip;
    const i = rdapInfo(await json('https://rdap.org/ip/' + ip));
    out.hostName = i.name;
    out.host = (i.abuse.length ? i.abuse : i.emails).slice(0, 2);
  }
  // Регистратор домена не управляет файлами сайта. Его контакты храним отдельно,
  // никогда не добавляем в список получателей претензии «хостингу».
  const d = rdapInfo(await json('https://rdap.org/domain/' + root));
  out.regName = d.name; out.reg = (d.abuse.length ? d.abuse : d.emails).slice(0, 2);
  out.cf = isCloudflare(out.hostName, out.host);
  out.proxy = isProxyNetwork(out.hostName, out.host);
  return out;
}

// A public cue uses one of the same two recheck slots, never an extra search or a visit to a candidate.
export async function recheckFromSearch(app,{lookup=search,now=()=>Date.now(),signalOnly=false}={}){
  const c=app.ctx(), all=(c.data.w_piracy||[]).filter(f=>publicEvidenceUrl(f.url));
  const pilot=activeCue(c.settings?.piracy?.publicCue);
  const oldEnough=(stamp)=>now()-(Date.parse(stamp)||0)>=3*864e5;
  const age=(stamp)=>Date.parse(stamp)||0;
  const checkDate=f=>f.checkAttemptAt||f.skipCheckAt||f.checkedAt;
  const cueRow=pilot&&all.filter(f=>f.bookId===pilot.bookId&&!isLegit(hostOf(f.url))&&['new','skip','gone','sent','host','search'].includes(f.status||'new')&&oldEnough(f.cueAttemptAt))
    .sort((a,b)=>age(a.cueAttemptAt)-age(b.cueAttemptAt)||(b.foundAt||'').localeCompare(a.foundAt||''))[0];
  const ordinary=signalOnly?[]:all.filter(f=>f.id!==cueRow?.id&&(['skip','sent','host','search'].includes(f.status)||(f.status==='new'&&historyReview(f)))&&oldEnough(checkDate(f)))
    .sort((a,b)=>age(checkDate(a))-age(checkDate(b))).slice(0,cueRow?1:2);
  if(cueRow)ordinary.unshift(cueRow);
  for(const f of ordinary){
    const safe=publicEvidenceUrl(f.url), hostname=hostOf(safe);
    const at=new Date(now()).toISOString();
    if(f.id===cueRow?.id){
      const live=activeCue(app.ctx().settings?.piracy?.publicCue);
      if(!live||live.revision!==pilot.revision)continue;
      await app.store.patch('w_piracy',f.id,{cueAttemptAt:at,cueCheckState:'not-observed'});
      try{
        const answer=await lookup(cueQuery(safe,pilot),{allowSparse:true});
        const match=(answer.res||[]).find(r=>cueMatch(r,safe,pilot));
        const latest=(app.ctx().data.w_piracy||[]).find(x=>x.id===f.id);
        const live=activeCue(app.ctx().settings?.piracy?.publicCue);
        if(!match||!latest||!live||live.revision!==pilot.revision||exactEvidenceKey(latest.url)!==exactEvidenceKey(safe))continue;
        const prior=latest.cueSignal?.revision===pilot.revision?latest.cueSignal:null;
        await app.store.patch('w_piracy',f.id,{cueCheckState:'title-match',cueSignal:{
          revision:pilot.revision,at,firstSeenAt:prior?.firstSeenAt||at,url:exactEvidenceKey(safe),publicPage:pilot.publicPage,source:String(answer.name||'Поиск').slice(0,100),
          review:prior?.review||'needs-review',
        }});
      }catch(error){
        await app.store.patch('w_piracy',f.id,{cueCheckState:'uncheckable'});
        if(error?.limit)break;
      }
      continue;
    }
    await app.store.patch('w_piracy',f.id,{checkAttemptAt:at,checkState:'not-observed'});
    try{
      const answer=await lookup('site:'+hostname+' "'+plainTitle(f.title).replace(/["\r\n]/g,' ').slice(0,140)+'"');
      const match=(answer.res||[]).find(r=>exactEvidenceKey(r.url)===exactEvidenceKey(safe));
      if(!match)continue;
      const latest=(app.ctx().data.w_piracy||[]).find(x=>x.id===f.id);
      if(!latest)continue;
      const e=makeEvidence(match,{at,source:answer.name,original:latest.evidence?.original||''});
      if(!e)continue;
      const update=mergeObservation(latest,e,answer.name);
      await app.store.patch('w_piracy',f.id,{evidence:update.evidence,checkedAt:at,checkState:'search-hit',...(update.status!==latest.status?{status:update.status,sure:update.sure,back:update.back,ownerEvidence:update.ownerEvidence,goneMaybe:update.goneMaybe,why:update.why}:{})});
    }catch(error){
      await app.store.patch('w_piracy',f.id,{checkState:'uncheckable'});
      if(error?.limit)break;
    }
  }
  return ordinary.length;
}
// Раз в сутки сама (не на localhost и только когда книги пришли с сервера)
let armed = false;
export function autoPiracy(app, after) {
  if (armed || typeof window === 'undefined' || /^(localhost|127\.)/.test(location.hostname)) return;
  const st = app.store, s = st.settings || app.ctx().settings;
  if (st.mode !== 'firebase' || !(st.data?.w_books || []).length) return;
  if (s.piracy?.off) { armed = true; return; }
  const last = Date.parse(s.piracy?.at || 0) || 0;
  armed = true;
  setTimeout(()=>{if(!scanState.busy)recheckFromSearch(app).catch(e=>console.warn('Повторная сверка выдачи:',e));},90000);
  if (Date.now() - last < 22 * 3600e3) return;
  // не мешаем открытию приложения; если за это время круглосуточный поиск сервиса отчитался (piracy.at свежий) — сами не ищем
  setTimeout(() => { if (Date.now() - (Date.parse(app.ctx().settings.piracy?.at || 0) || 0) < 22 * 3600e3) return; scan(app).then(() => after?.(app)).catch((e) => console.warn('Поиск пиратских копий:', e)); }, 30000);
}
export { hostOf };


