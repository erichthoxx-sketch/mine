// Compare the inputs of the actual requests, not labels, object key order or unrelated settings.
const str=x=>String(x??'');
const ids=xs=>[...new Set((xs||[]).map(x=>str(x.id)).filter(Boolean))].sort();
export function refreshIdentity(app){
 const s=app.ctx().settings||{},d=s.direct||{},m=d.metrika||{};
 return {uid:str(app.store.user?.uid),token:str(s.directToken),client:str(d.clientLogin).trim(),proxy:str(d.proxy).replace(/\/+$/,''),sandbox:!!d.sandbox,counter:str(m.counterId),goals:ids(m.goals),firstTen:ids((m.goals||[]).slice(0,10))};
}
export const sameAccount=(a,b)=>['uid','client','proxy','sandbox'].every(k=>a[k]===b[k]);
export function assertRefreshIdentity(a,b){
 if(!sameAccount(a,b)||a.token!==b.token||a.counter!==b.counter||JSON.stringify(a.goals)!==JSON.stringify(b.goals)||JSON.stringify(a.firstTen)!==JSON.stringify(b.firstTen)){
  const e=new Error('Настройки подключения действительно изменились во время обновления.');e.code='DIRECT_CONTEXT_CHANGED';throw e;
 }
}
export async function retryChangedConnection(read,canRetry,onRetry=()=>{}){
 try{return await read();}catch(e){if(e.code!=='DIRECT_CONTEXT_CHANGED'||!canRetry())throw e;onRetry();return read();}
}
