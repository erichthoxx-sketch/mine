// Read-only Firebase server snapshot candidate. Not wired to imports or writes.
// Uses the active Firebase user, exact owner-scoped paths, existing Security Rules;
// never uses IAM, a service account, a proxy, stored credentials or a token in a URL.
const names=['sales','books'];
const MAX_RESPONSE_BYTES=24*1024*1024;
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const fail=message=>{throw Error(message);};
// Opaque API handles are bytes encoded in base64. Do not retain or use malformed handles.
const transactionHandle=x=>typeof x==='string'&&x.length>0&&x.length<=8192&&/^[A-Za-z0-9+/_-]+={0,2}$/.test(x)&&x.replace(/=+$/,'').length%4!==1&&(!x.endsWith('=')||x.length%4===0);
const freezeDeep=x=>{
  if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freezeDeep(v);Object.freeze(x);}
  return x;
};
function value(v) {
  if(!object(v)||Object.keys(v).length!==1)fail('Неизвестный тип значения в серверной копии.');
  const key=Object.keys(v)[0],raw=v[key];
  switch(key){
  case 'nullValue': if(raw===null||raw==='NULL_VALUE')return null;break;
  case 'booleanValue':if(typeof raw==='boolean')return raw;break;
  case 'stringValue':if(typeof raw==='string')return raw;break;
  case 'integerValue':if(typeof raw==='string'&&/^-?\d+$/.test(raw)&&Number.isSafeInteger(Number(raw)))return Number(raw);break;
  case 'doubleValue':if(typeof raw==='number'&&Number.isFinite(raw))return raw;break;
  case 'mapValue':if(object(raw)&&(!own(raw,'fields')||object(raw.fields)))return fields(raw.fields||{});break;
  case 'arrayValue':if(object(raw)&&(!own(raw,'values')||Array.isArray(raw.values)))return (raw.values||[]).map(value);break;
  }
  // Firestore timestamps/references/bytes/geopoints need a faithful decoder before
  // they may enter any import logic; do not silently coerce them into strings.
  fail('Тип серверного поля не поддержан — сверка остановлена.');
}
function fields(raw) {
  if(!object(raw))fail('Некорректные поля серверной записи.');
  const entries=Object.entries(raw);
  if(entries.some(([key])=>['__proto__','constructor','prototype'].includes(key)))fail('Некорректное имя серверного поля.');
  return Object.fromEntries(entries.map(([key,v])=>[key,value(v)]));
}
function normalizeTime(s) {
  if(typeof s!=='string')return null;
  const m=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(s);
  if(!m||!Number.isFinite(Date.parse(s)))return null;
  return m[1]+'.'+(m[2]||'').padEnd(9,'0')+'Z';
}
// HTTP runQuery's REST stream is consumed as a complete JSON array. StructuredQuery
// does not use a page token; no limit, offset, cursor, or collectionGroup is sent.
// 'done' is documented optional; if present, it must terminate the array.
// Require a server readTime even for an empty result, and the same exact time in both queries.
function queryRows(raw,{prefix,transactionFirst,expectedTime=null,started,now}) {
  if(!Array.isArray(raw)||!raw.length)fail('Нет полного ответа серверного запроса.');
  let readTime=null,done=false,transaction=null;
  const rows=[],ids=new Set();
  for(const [index,entry] of raw.entries()){
    if(!object(entry)||done||own(entry,'error')||Object.keys(entry).some(k=>!['transaction','document','readTime','skippedResults','done'].includes(k)))fail('Некорректный или неполный поток серверного ответа.');
    if(own(entry,'transaction')){
      if(!transactionFirst||index!==0||Object.keys(entry).length!==1||!transactionHandle(entry.transaction))fail('Не подтверждена серверная транзакция чтения.');
      transaction=entry.transaction;continue;
    }
    if(own(entry,'skippedResults')&&entry.skippedResults!==0)fail('Сервер пропустил часть записей.');
    if(own(entry,'readTime')){
      const time=normalizeTime(entry.readTime);
      if(!time||Date.parse(time)<started-120000||Date.parse(time)>now()+120000)fail('Серверное время снимка не подтверждено.');
      // General RunQuery may report increasing readTime values. The candidate
      // deliberately rejects that valid shape rather than guessing a common instant.
      // A failure here is not evidence that the network or service is down.
      if(readTime&&time!==readTime||expectedTime&&time!==expectedTime)fail('Сервер вернул разные отметки времени чтения. Единая точка снимка не подтверждена; это не ошибка связи.');
      readTime=time;
    }
    if(own(entry,'document')){
      if(!readTime||!own(entry,'readTime'))fail('Запись без подтвержденного серверного времени.');
      const d=entry.document;
      if(!object(d)||typeof d.name!=='string'||!d.name.startsWith(prefix))fail('Запись вне выбранной коллекции.');
      const id=d.name.slice(prefix.length);
      if(!id||id.includes('/')||ids.has(id))fail('Повторная или чужая серверная запись.');
      const data=fields(d.fields??{});
      if(own(data,'id')&&data.id!==id)fail('ID записи не совпадает с ее серверным путем.');
      ids.add(id);rows.push({...data,id});
    }else if(!own(entry,'readTime')&&!own(entry,'done'))fail('Нет подтверждения результата запроса.');
    if(own(entry,'done')){if(entry.done!==true)fail('Сервер не подтвердил завершение потока.');done=true;}
  }
  if(!readTime||transactionFirst&&!transaction)fail('Не подтвержден полный серверный снимок.');
  return {rows,readTime,transaction};
}
// Limit decoded HTTP bytes while streaming, not after response.text() has allocated
// an arbitrarily large body. The browser may deliver one large chunk; never decode
// or append bytes beyond the configured cap. A missing stream is fail-closed.
async function readLimitedJson(response,signal,maxBytes) {
  const size=response.headers?.get?.('Content-Length');
  if(typeof size==='string'&&/^\d+$/.test(size)&&Number(size)>maxBytes)fail('Серверный ответ превышает допустимый размер.');
  if(!response.body||typeof response.body.getReader!=='function')fail('Нет подтвержденного потока JSON-ответа Firebase.');
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true}),chunks=[];
  let bytes=0,complete=false,cancelled=false;
  const cancel=()=>{
    if(cancelled)return;cancelled=true;
    try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* cleanup only */}
  };
  signal?.addEventListener('abort',cancel,{once:true});
  try{
    while(true){
      if(signal?.aborted)fail('Сверка отменена.');
      let part;
      try{part=await reader.read();}catch{fail('Не получен полный поток JSON-ответа Firebase.');}
      if(signal?.aborted)fail('Сверка отменена.');
      if(part.done){complete=true;break;}
      if(!(part.value instanceof Uint8Array))fail('Некорректный поток JSON-ответа Firebase.');
      bytes+=part.value.byteLength;
      if(bytes>maxBytes)fail('Серверный ответ превышает допустимый размер.');
      try{chunks.push(decoder.decode(part.value,{stream:true}));}catch{fail('Некорректная кодировка JSON-ответа Firebase.');}
    }
    try{chunks.push(decoder.decode());return JSON.parse(chunks.join(''));}
    catch{fail('Не получен полный JSON-ответ Firebase.');}
  }finally{
    signal?.removeEventListener('abort',cancel);
    if(!complete)cancel();
    try{reader.releaseLock();}catch{/* pending cancellation */}
  }
}

function deadline(work,timeoutMs,signal) {
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  let timer,onAbort;
  if(signal?.aborted)cancel();
  signal?.addEventListener('abort',cancel,{once:true});
  const aborted=new Promise((_,reject)=>{
    onAbort=()=>reject(Error('Серверная сверка не подтверждена: истекло время или запрос отменен.'));
    if(controller.signal.aborted)onAbort();else controller.signal.addEventListener('abort',onAbort,{once:true});
    timer=setTimeout(cancel,timeoutMs);
  });
  return Promise.race([Promise.resolve().then(()=>work(controller.signal)),aborted]).finally(()=>{
    clearTimeout(timer);signal?.removeEventListener('abort',cancel);controller.signal.removeEventListener('abort',onAbort);
  });
}
// For review only. Caller must use the returned immutable pair directly, not the
// mutable SDK listener cache. No code in this module writes sales or books.
export async function freshRestSalesSnapshot(store,projectId,{timeoutMs=25000,cleanupMs=1500,maxResponseBytes=MAX_RESPONSE_BYTES,signal,fetchImpl=globalThis.fetch,now=Date.now}={}) {
  if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<=0||maxResponseBytes>MAX_RESPONSE_BYTES)fail('Некорректный предел серверного ответа.');
  if(typeof projectId!=='string'||!/^[a-z][a-z0-9-]{3,62}$/.test(projectId))fail('Некорректный проект Firebase.');
  if(store?.mode!=='firebase'||!store.user?.uid||typeof store.F?.waitForPendingWrites!=='function'||typeof fetchImpl!=='function')fail('Нет подтвержденной сессии Firebase.');
  const user=store.auth?.currentUser,uid=store.user.uid;
  if(!user||user.uid!==uid||!/^[-_A-Za-z0-9]{1,128}$/.test(uid)||typeof user.getIdToken!=='function')fail('Не подтвержден текущий аккаунт.');
  const sameUser=()=>store.user?.uid===uid&&store.auth?.currentUser===user&&user.uid===uid;
  const confirmedNoPending=()=>names.every(n=>store.pending?.[n]===false);
  const check=activeSignal=>{
    if(activeSignal?.aborted)fail('Сверка отменена.');
    if(!sameUser())fail('Аккаунт изменился во время сверки.');
    if(!confirmedNoPending())fail('Нет подтверждения отсутствия локальных незаписанных изменений.');
  };
  check(signal);
  const resource='projects/'+projectId+'/databases/(default)',base='https://firestore.googleapis.com/v1/'+resource;
  const parent=resource+'/documents/users/'+uid,queryUrl=base+'/documents/users/'+encodeURIComponent(uid)+':runQuery';
  const started=now();
  let token=null,tx=null;
  async function post(url,body,activeSignal,rollback=false,captureTransaction=false){
    if(!rollback)check(activeSignal);else if(!sameUser())return;
    if(!token||activeSignal?.aborted)fail('Сверка отменена.');
    // Token exists in memory only, sent to exactly the fixed official endpoint in
    // the Authorization header. No redirect, credentials, referrer, logs or token return.
    let response;
    try{response=await fetchImpl(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:activeSignal,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});}
    catch{fail('Нет подтвержденного HTTP-ответа Firebase.');}
    if(!response?.ok){
      if(response?.status===401||response?.status===403)fail('Firebase не разрешил чтение этой коллекции. Данные не изменены.');
      fail('Сервер Firebase не подтвердил запрос.');
    }
    if(rollback)return;
    const payload=await readLimitedJson(response,activeSignal,maxResponseBytes);
    // Save only the opaque cleanup handle before a possible pending-write/account
    // check fails after the HTTP read. No use of the response data before check.
    if(captureTransaction&&!activeSignal?.aborted&&sameUser()&&Array.isArray(payload)&&transactionHandle(payload[0]?.transaction))tx=payload[0].transaction;
    check(activeSignal);return payload;
  }
  let result;
  try{
    result=await deadline(async activeSignal=>{
      check(activeSignal);
      // The SDK promise resolves only after writes pending at invocation are acknowledged.
      try{await store.F.waitForPendingWrites(store.db);}catch{fail('SDK не подтвердил очередь локальных изменений.');}
      check(activeSignal);
      let confirmedToken;
      try{confirmedToken=await user.getIdToken();}catch{fail('Не подтвержден текущий вход Firebase.');}
      check(activeSignal);token=confirmedToken;confirmedToken=null;if(typeof token!=='string'||!token)fail('Не подтвержден текущий вход Firebase.');
      const query=name=>({from:[{collectionId:name,allDescendants:false}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}]});
      const salesRaw=await post(queryUrl,{structuredQuery:query('sales'),newTransaction:{readOnly:{}}},activeSignal,false,true);
      const sales=queryRows(salesRaw,{prefix:parent+'/sales/',transactionFirst:true,started,now});
      if(!tx||tx!==sales.transaction)fail('Не подтверждена серверная транзакция чтения.');
      const booksRaw=await post(queryUrl,{structuredQuery:query('books'),transaction:tx},activeSignal);
      const books=queryRows(booksRaw,{prefix:parent+'/books/',transactionFirst:false,expectedTime:sales.readTime,started,now});
      if(books.readTime!==sales.readTime)fail('Коллекции прочитаны в разное серверное время.');
      check(activeSignal);
      return freezeDeep({sales:sales.rows,books:books.rows,readTime:sales.readTime,uid,source:'firestore-rest-readonly'});
    },timeoutMs,signal);
  }finally{
    // A read-only transaction can be rolled back, never committed. If the account
    // changed or cleanup timed out, expiry is harmless; no further reads or writes.
    if(tx&&token&&sameUser()){
      try{await deadline(async cleanupSignal=>{await post(base+'/documents:rollback',{transaction:tx},cleanupSignal,true);},cleanupMs);}
      catch{/* read-only transaction will expire automatically */}
    }
    token=null;tx=null;
  }
  // The account or pending status may change while rollback is awaited.
  check(signal);return result;
}
