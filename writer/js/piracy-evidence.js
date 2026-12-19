function publicEvidenceUrl(raw) {
  try {
    const u=new URL(String(raw||'').trim());
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port) return '';
    const h=u.hostname.toLowerCase();
    if(!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(h)||/^\d+(?:\.\d+)+$/.test(h)||/(?:^|\.)(localhost|local|internal|onion|test|invalid)$/.test(h))return '';
    if([...u.searchParams.keys()].some(x=>/^(?:access[_-]?token|token|key|auth|password|signature|sig|session|code|credential|x-amz-.+)$/i.test(x)))return '';
    u.hash='';
    if(u.href.length>1000)return '';
    return u.href;
  }catch{return '';}
}
function exactEvidenceKey(raw) {
  const clean=publicEvidenceUrl(raw);if(!clean)return '';
  const u=new URL(clean);
  for(const key of [...u.searchParams.keys()])if(/^utm_[a-z]+$|^(?:fbclid|gclid|yclid)$/i.test(key))u.searchParams.delete(key);
  return u.href;
}
function makeEvidence(hit,{source='Выдача поиска',at=new Date().toISOString(),original=''}={}) {
  const url=publicEvidenceUrl(hit.url);if(!url)return null;
  const title=String(hit.title||hit.page||'').slice(0,200).replace(/\s+/g,' ').trim();
  // Search snippets are signals only. Never retain them or reconstruct the source text.
  const sourceWords=`${title} ${hit.snip||''}`;
  const partial=/ознакомительн|бесплатный отрывок|только фрагмент|пробная глава/i.test(sourceWords);
  const allegation=partial?'excerpt':/полная версия|читать полностью|книга целиком|(?:весь|полный) текст/i.test(sourceWords)?'full_hint':/платн(?:ая|ые|ую|ой)\s+глав/i.test(sourceWords)?'paid_hint':'unknown';
  return {url,original:publicEvidenceUrl(original),at:String(at),snapshot:{kind:'search-metadata',source:String(source).slice(0,100),label:allegation},allegation};
}
const legacyInWork=f=>f.sure===true&&f.via==='manual'&&!!f.sentAt&&['sent','host','search'].includes(f.status);
function claimAllowed(f){return !!f&&!!publicEvidenceUrl(f.url)&&(legacyInWork(f)||(['full','paid'].includes(f.ownerEvidence?.kind)&&!!f.ownerEvidence?.at));}
function autoClaimAllowed(f){return claimAllowed(f)&&legacyInWork(f)&&f.ownerEvidence?.manualOnly!==true;}
function caseGroup(f){return f.mirrorOf?`${f.bookId}|${f.mirrorOf}`:`${f.bookId}|${f.id}`;}
function groupEvidence(rows){
  const groups=new Map();
  for(const f of rows){const key=caseGroup(f);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(f);}
  return [...groups.values()];
}
function evidencePriority(f,now=Date.now()){
  const kind=f.ownerEvidence?.kind;
  const published=Date.parse(f.ownerEvidence?.chapterDate||'');
  if(kind==='paid'&&Number.isFinite(published)&&published<=now&&now-published<=14*864e5)return 0;
  if(kind==='full')return 1;
  if(kind==='paid')return 2;
  if(f.evidence?.allegation==='full_hint')return 3;
  if(f.evidence?.allegation==='paid_hint')return 4;
  if(f.evidence?.allegation==='excerpt')return 6;
  return 5;
}
function evidenceLabel(f){
 const kind=f.ownerEvidence?.kind;
 if(kind==='full')return 'Полная копия · подтверждено';
 if(kind==='paid')return evidencePriority(f)===0?'Свежая платная глава · подтверждено':'Платная глава · подтверждено';
 if(f.evidence?.allegation==='full_hint')return 'Выдача обещает полный текст · нужно проверить';
 if(f.evidence?.allegation==='paid_hint')return 'Упомянута платная глава · нужно проверить';
 if(f.evidence?.allegation==='excerpt')return 'Похоже на ознакомительный отрывок · не подтверждено';
 if(legacyInWork(f))return 'Отправлено вручную · прежняя запись';
 return 'Что выложено — не подтверждено';
}
function mergeObservation(f,e,source){
  if(!f)return null;
  const previous=f.evidence?.allegation;
  const strengthened=['full_hint','paid_hint'].includes(e.allegation)&&previous!==e.allegation;
  const reopen=f.status==='skip'&&strengthened;
  return {...f,evidence:{...e,original:e.original||f.evidence?.original||'',source},checkedAt:e.at,
    ...(reopen?{status:'new',sure:false,back:true,ownerEvidence:null,goneMaybe:false,why:'В поиске появились новые признаки. Нужна повторная проверка владельцем.'}:{})};
}
export { publicEvidenceUrl, exactEvidenceKey, makeEvidence, claimAllowed, autoClaimAllowed, caseGroup, groupEvidence, evidencePriority, evidenceLabel, mergeObservation };

