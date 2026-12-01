import { esc, acts, openSheet, toast, uid } from '../../../js/ui.js';
import { piracyPlaceCandidates, applyPiracyPlaces } from '../piracy-places.js';
import { demo, putLog } from '../demo.js';
import { call } from '../api.js';

const app=()=>window.__app;
const ready=a=>a.store.mode!=='firebase'||!!a.store.loaded?.w_piracy;
const rows=a=>piracyPlaceCandidates(a.ctx().data.w_piracy||[]);
const real=a=>!demo.on&&!a.ctx().settings.direct?.sandbox;
const canApply=camp=>camp?.type==='UNIFIED_CAMPAIGN'&&!['ARCHIVED','ENDED','CONVERTED'].includes(camp.state)&&camp.strategy?.network&&camp.strategy.network!=='SERVING_OFF';
export function piracyPlacesHtml(a,camp=null){
  if(!real(a))return '';
  const c=a.ctx(), list=rows(a), seen=Array.isArray(camp?.excludedSites)?new Set(camp.excludedSites.map(x=>String(x).toLowerCase())):null;
  const domainCount=list.length;
  return '<div class="card"><div class="row between"><h2 style="margin:0">Запрещённые площадки · пираты</h2>'+
    (ready(a)&&domainCount?'<button data-act="piracyPlaces.copy">Скопировать домены</button>':'')+'</div>'+
    (!ready(a)?'<p class="small muted">Загружается реестр защиты от пиратства.</p>':
    '<p class="small muted">Из «Мастерской», без повторного ввода. '+domainCount+' доменов-кандидатов. Непроверенные и отклонённые находки не включаются; автоматическая оценка не заменяет проверку.</p>'+
    (domainCount?'<details><summary>Посмотреть домены ('+domainCount+')</summary><div class="list">'+list.map(x=>'<div class="item"><b>'+esc(x.domain)+'</b><div class="small muted">'+esc(x.books.join(' · '))+' · находок '+x.count+(x.manual?' · есть ручное подтверждение':' · автоматическая находка')+(seen?(seen.has(x.domain)?' · уже исключён':' · не в последнем списке'):'')+'</div></div>').join('')+'</div></details>':'<p class="small muted">Подходящих находок пока нет.</p>')+
    (canApply(camp)&&domainCount?'<div class="row" style="margin-top:12px"><button data-act="piracyPlaces.apply" data-cid="'+esc(String(camp.id))+'">Выбрать и добавить в кампанию</button></div>':'')+
    '<p class="small muted">Никаких автоматических запретов: сначала проверь список. При применении старые исключения сохраняются. Можно также вставить список в параметры «Запрет показов» в кабинете Яндекса.</p>')+'</div>';
}
acts['piracyPlaces.copy']=async()=>{
  const a=app();if(!real(a)||!ready(a))return false;
  const text=rows(a).map(x=>x.domain).join('\n');
  if(!text)return false;
  try{await navigator.clipboard.writeText(text);toast('Домены скопированы');}catch{openSheet('Запрещённые площадки','<textarea readonly rows="12">'+esc(text)+'</textarea>',null);}
  return false;
};
acts['piracyPlaces.apply']=d=>{
  const a=app(), camp=(a.snap('main')?.campaigns||[]).find(x=>String(x.id)===d.cid);
  if(!real(a)||!ready(a)||!canApply(camp))return false;
  const list=rows(a);
  openSheet('Запретить показы на площадках','<p>Кампания: <b>'+esc(camp.name)+'</b>. Отметь домены, которые действительно хочешь исключить. Существующие исключения не удаляются, бюджет и стратегия не меняются.</p><div class="list">'+list.map(x=>'<label class="d-check"><input type="checkbox" name="domain" value="'+esc(x.domain)+'"'+(x.manual?' checked':'')+'> '+esc(x.domain)+' <span class="small muted">'+esc(x.books.join(' · '))+'</span></label>').join('')+'</div>',
    async fd=>{
      const selected=[...new Set(fd.getAll('domain'))], current=a.ctx().settings, identity=JSON.stringify([a.store.user?.uid||'',current.directToken||'',current.direct?.clientLogin||'',current.direct?.proxy||'']);
      const check=()=>{const s=a.ctx().settings;if(!real(a)||!ready(a)||identity!==JSON.stringify([a.store.user?.uid||'',s.directToken||'',s.direct?.clientLogin||'',s.direct?.proxy||'']))throw Error('Подключение изменилось.');};
      if(!selected.length){toast('Выбери хотя бы один домен');return false;}
      if(selected.some(x=>!rows(a).some(r=>r.domain===x))){toast('Реестр изменился. Открой список заново.');return false;}
      let r;
      try{
        check();r=await applyPiracyPlaces((method,params)=>call(current,'campaigns',method,params,method==='get'?2:0,undefined,'v501'),Number(camp.id),selected,check);
      }catch(e){toast('Не удалось подтвердить запись: '+e.message+'. Проверь список в кабинете Яндекса.');return false;}
      try{await putLog(a,{id:'l'+uid(),at:new Date().toISOString(),by:'app',do:'exclude',cid:camp.id,text:'Кампания «'+camp.name+'»: исключения из защиты от пиратов — '+r.added.join(', '),why:'Ручной выбор доменов из реестра Мастерской',ok:r.verified,errors:r.verified?[]:['Яндекс не подтвердил весь список при повторном чтении'],warnings:r.warnings});}catch(e){console.warn('Журнал исключений:',e);}
      toast(r.verified?(r.added.length?'Добавлено и проверено: '+r.added.length:'Все выбранные домены уже исключены'):'Яндекс не подтвердил весь список. Проверь кабинет.');
    },{submitText:'Добавить выбранные в Яндекс'});
  return false;
};
