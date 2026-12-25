// Keep the installed PWA's origin / manifest / IndexedDB unchanged.
export const OWNER_ORIGIN='https://codex-freitag-aitunnel.freitag-ai-test.pages.dev';
export const OSI='/ai/workbench/';
export function destination(url){const u=new URL(url);return u.origin===OWNER_ORIGIN&&u.pathname==='/ai/'&&!u.hash&&!u.searchParams.has('view')?OSI:null;}
export async function gatewayReady(fetcher=fetch,timeoutMs=2500){const c=new AbortController();let timer;try{return await Promise.race([ (async()=>{const r=await fetcher(OSI+'health',{cache:'no-store',credentials:'same-origin',signal:c.signal});if(!r.ok)return false;const d=await r.json();return d.ok===true&&d.version==='unified-owner-v1';})(),new Promise(resolve=>{timer=setTimeout(()=>{c.abort();resolve(false)},timeoutMs)}) ]);}catch{return false;}finally{clearTimeout(timer)}}
export async function boot({loc=location,fetcher=fetch,load=()=>import('./app.js'),doc=document}={}){
 const target=destination(loc.href);const isOwner=new URL(loc.href).origin===OWNER_ORIGIN;
 const ready=isOwner&&await gatewayReady(fetcher);
 if(target&&ready){loc.replace(target);return 'osi';}
 const link=doc.querySelector('#f-osi-link');if(link)link.hidden=!ready;
 await load();return 'chat';
}
if(typeof window!=='undefined')void boot();
