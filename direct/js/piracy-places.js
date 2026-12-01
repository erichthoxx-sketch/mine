import { isLegit } from '../../writer/js/piracy.js';

export function piracyDomain(raw){
  try{
    const u=new URL(String(raw||''));
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';
    const h=u.hostname.toLowerCase().replace(/\.$/,'').replace(/^www\./,'');
    if(h.length>253||!h.includes('.')||!/[a-z]/.test(h.split('.').at(-1))||!h.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))||isLegit(h))return '';
    return h;
  }catch{return '';}
}
// Workshop findings are candidates, not a finding of infringement. Uncertain and dismissed pages are not proposed.
export function piracyPlaceCandidates(findings=[]){
  const by=new Map();
  for(const f of findings){
    if(f?.status==='skip'||f?.sure!==true)continue;
    const domain=piracyDomain(f.url);
    if(!domain)continue;
    const r=by.get(domain)||{domain,count:0,books:new Set(),manual:false,removed:0};
    r.count++;if(f.title)r.books.add(f.title);
    if(/добавлено вручную|вы подтвердили/i.test(f.why||''))r.manual=true;
    if(f.status==='gone')r.removed++;
    by.set(domain,r);
  }
  return [...by.values()].map(x=>({...x,books:[...x.books]})).sort((a,b)=>a.domain.localeCompare(b.domain));
}
const key=x=>String(x).trim().toLowerCase().replace(/\.$/,'');
export function mergePiracyPlaces(existing, selected){
  if(!Array.isArray(existing)||!existing.every(x=>typeof x==='string'))throw Error('Не удалось прочитать действующий список исключений');
  const seen=new Set(existing.map(key)), added=[];
  for(const d of selected){
    if(piracyDomain('https://'+d)!==d)throw Error('Недопустимый домен: '+d);
    if(!seen.has(key(d))){seen.add(key(d));added.push(d);}
  }
  const next=[...existing,...added];
  if(next.length>1000)throw Error('Лимит Яндекса — 1000 площадок. Список не изменён.');
  return {next,added};
}
export function readExcludedSites(raw,cid){
  if(!raw||String(raw.Id)!==String(cid)||raw.Type!=='UNIFIED_CAMPAIGN'||['ARCHIVED','ENDED','CONVERTED'].includes(raw.State))throw Error('Нужна доступная единая перфоманс-кампания');
  if(raw.ExcludedSites===null)return [];
  if(Array.isArray(raw.ExcludedSites?.Items)&&raw.ExcludedSites.Items.every(x=>typeof x==='string'))return raw.ExcludedSites.Items;
  throw Error('Яндекс не вернул текущие запрещённые площадки. Запись отменена.');
}
// Injected API for tests. The only write is the merged ExcludedSites array, followed by verification.
export async function applyPiracyPlaces(api,cid,selected,check=()=>{}){
  const get=async()=>readExcludedSites((await api('get',{SelectionCriteria:{Ids:[cid]},FieldNames:['Id','Type','State','ExcludedSites']})).Campaigns?.[0],cid);
  const old=await get(), {next,added}=mergePiracyPlaces(old,selected);
  if(!added.length)return {added,verified:true,warnings:[]};
  check();
  const result=(await api('update',{Campaigns:[{Id:cid,ExcludedSites:{Items:next}}]})).UpdateResults?.[0];
  if(!result||String(result.Id)!==String(cid)||result.Errors?.length)throw Error(result?.Errors?.map(e=>e.Details||e.Message).join('; ')||'Яндекс не подтвердил изменение');
  check();
  const actual=new Set((await get()).map(key));
  return {added,verified:next.every(x=>actual.has(key(x))),warnings:(result.Warnings||[]).map(e=>e.Details||e.Message||'Предупреждение Яндекса')};
}
