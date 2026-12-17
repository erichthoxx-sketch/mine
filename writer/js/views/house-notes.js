import { esc, acts, forms, toast, ask } from '../../../js/ui.js';
import { openHouseStore } from '../../../js/house-notes.js';
import { loadSiteRaw, loadMailCfg, mailCall } from '../../../js/sitepub.js';
import { siteTabs } from './mail.js';
let s;
const app=()=>window.__app;
const blank=()=>({id:'',title:'',text:'',status:'draft',publishAt:null,updatedAt:null});
const active=()=>app()?.ui?.route==='/site/notes';
const focused=()=>document.activeElement?.matches?.('#hn-editor input,#hn-editor textarea');
const draw=(force=false)=>{if(active()&&(force||!focused()))app().rerender();};
const due=(n)=>n.status==='scheduled'&&Date.parse(n.publishAt)>Date.now();
const status=(n)=>n.status==='draft'?'Черновик':due(n)?'Запланирована':'Готова к показу';
const msk=(iso)=>Number.isFinite(Date.parse(iso))?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(iso))+' мск':'';
const datetime=(iso)=>Number.isFinite(Date.parse(iso))?new Date(Date.parse(iso)+10800000).toISOString().slice(0,16):'';
const notesDirty=()=>!!(s?.dirty||s?.saving);
const errorText=e=>e?.code==='permission-denied'?'Нет доступа к запискам. Проверьте вход и настройки синхронизации.':(e?.message||'Синхронизация недоступна.');
const choose=(m,n=blank())=>{m.note={...n};m.stamp=due(n)?datetime(n.publishAt):'';m.dirty=false;m.conflict=false;m.preview=false;};
if(typeof window!=='undefined'){
  window.addEventListener('beforeunload',e=>{if(notesDirty()){e.preventDefault();e.returnValue='';}});
  window.addEventListener('focus',()=>draw());
}
async function audience(m,user){
  m.mail='Проверяю отдельную аудиторию…';
  try{
    const path=String((await loadSiteRaw())?.mailUrl||'').trim();
    if(!path){m.mail='Подписка на записки пока не подключена.';return;}
    const url=new URL(path);url.searchParams.set('a','capabilities');
    const r=await fetch(url,{cache:'no-store'});
    if(!r.ok||!(await r.json()).houseNotes){m.mail='Подписка на записки пока не подключена.';return;}
    const cfg=await loadMailCfg(user.uid,await user.getIdToken());
    if(!cfg?.key){m.mail='Для просмотра отдельной аудитории настройте доступ в «Почте».';return;}
    const st=await mailCall(path,cfg.key,{op:'houseStatus'});
    if(!Number.isFinite(Number(st?.active)))throw Error('Неясный ответ сервиса писем');
    m.mail=`Подписчиц: ${Number(st.active)||0}. Ждут подтверждения: ${Number(st.pending)||0}. Отправлено: ${Number(st.sent)||0}.`+(st.deliveryReady===true?'':' Отправка пока не подключена.');
  }catch{m.mail='Не удалось проверить статус отдельной аудитории.';}
  finally{if(s===m)draw();}
}
function watch(m){
  m.stop?.();m.loading=true;m.err='';
  m.stop=m.api.watchNotes(rows=>{
    if(s!==m)return;
    m.rows=rows;m.loading=false;m.err='';
    const current=m.rows.find(n=>n.id===m.note.id);
    if(!m.saving&&m.note.id&&current?.updatedAt!==m.note.updatedAt){
      if(m.dirty||focused())m.conflict=true;
      else choose(m,current||blank());
    }
    queueMicrotask(()=>draw());
  },e=>{if(s===m){m.err=errorText(e);m.loading=false;queueMicrotask(()=>draw());}});
  m.api.getSettings().then(r=>{if(s===m){m.settings=r;draw();}}).catch(()=>{});
}
function connect(store){
  const u=store.auth?.currentUser;
  if(!u||!store.db||!store.F){s?.stop?.();s=undefined;return null;}
  if(s?.uid===u.uid)return s;
  s?.stop?.();
  const m=s={uid:u.uid,api:openHouseStore(store.db,store.F),note:blank(),rows:[],stamp:''};
  watch(m);audience(m,u);return m;
}
const css=`<style>
.hn-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
@media(min-width:820px){.hn-grid{grid-template-columns:minmax(190px,.72fr) minmax(0,1.6fr)}}
.hn-list{display:grid;gap:8px;margin-top:12px}
.hn-list button{width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;min-height:48px}
.hn-list button[aria-current=true]{outline:2px solid var(--accent,currentColor);outline-offset:-2px}
.hn-list small{display:block;margin-top:4px;font-weight:400}
.hn-row,.hn-actions{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px}
.hn-row{justify-content:space-between}
.hn-actions{margin-top:12px}
.hn-actions button,.hn-row button{min-height:44px}
#hn-editor label{display:block;margin:14px 0 5px}
#hn-editor input,#hn-editor textarea{width:100%;box-sizing:border-box;font-size:16px}
#hn-editor textarea{min-height:clamp(220px,43vh,520px);line-height:1.6;resize:vertical}
.hn-preview{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;min-height:120px}
.hn-status{min-height:1.5em;margin:6px 0}
</style>`;
const capture=(m,d)=>{m.note.title=String(d.get('title')||'');m.note.text=String(d.get('text')||'');m.stamp=String(d.get('stamp')||'');m.dirty=true;};
function houseNotesView(a){
  const m=connect(a.store), head=siteTabs('notes');
  if(!m)return {html:`<section class="links-page">${head}<p class="muted">Для общих записок войдите в аккаунт. Пробный режим не меняет сайт.</p></section>`};
  const n=m.note, locked=m.saving?' disabled':'', released=n.status!=='draft';
  const hint=m.conflict?'На другом устройстве появилась новая версия. Скопируйте свой текст и обновите записку.':m.saving?'Сохраняю…':m.dirty?'Есть несохранённые изменения':n.id?status(n):'Новый черновик';
  const visibility=m.settings?.visible===false?'«Высотка» скрыта. Готовая записка будет видна только после открытия раздела.':m.settings?.visible===true?'«Высотка» открыта. Готовые записки видны читательницам.':'Видимость раздела настраивается в админке сайта.';
  const rows=[...m.rows].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).map(x=>`<button type="button" data-act="notes.select" data-id="${esc(x.id)}" aria-current="${x.id===n.id}"${locked}><strong>${esc(x.title||'Без названия')}</strong><small>${status(x)}${x.publishAt?' · '+esc(msk(x.publishAt)):''}</small></button>`).join('');
  const edit=`<form id="hn-editor" data-form="notes.save" novalidate>
    <label for="hn-title">Заголовок</label><input id="hn-title" name="title" maxlength="160" value="${esc(n.title)}" autocomplete="off"${locked}>
    <label for="hn-text">Текст</label><textarea id="hn-text" name="text" maxlength="24000"${locked}>${esc(n.text)}</textarea>
    <div class="hn-actions"><button type="submit" class="primary" value="save"${locked||(m.loading?' disabled':'')}>${released?'Сохранить изменения':'Сохранить черновик'}</button>${released?`<button type="submit" value="cancel"${locked}>${due(n)?'Снять с расписания':'Вернуть в черновики'}</button>`:`<button type="submit" value="now"${locked}>Опубликовать сейчас</button>`}</div>
    <label for="hn-time">Время публикации по Москве</label><input id="hn-time" name="stamp" type="datetime-local" value="${esc(m.stamp)}"${locked}>
    <div class="hn-actions"><button type="submit" value="schedule"${locked}>${due(n)?'Изменить время':'Запланировать'}</button>${n.id&&!released?`<button type="button" data-act="notes.delete"${locked}>Удалить черновик</button>`:''}</div>
    <p class="small muted">${esc(visibility)} Для публикации не нужно держать Мастерскую открытой.</p></form>`;
  const preview=`<h3>${esc(n.title||'Без названия')}</h3><div class="hn-preview">${esc(n.text).replace(/\*([^*\n]+)\*/g,'<em>$1</em>')||'Здесь появится текст записки.'}</div>`;
  return {html:`<section class="links-page">${css}${head}<p class="muted">«Записки» — рабочее название. Здесь черновики, расписание и отдельная аудитория.</p>${m.err?`<p class="down" role="alert">${esc(m.err)}</p>`:''}
    <div class="hn-grid"><div><article class="card"><div class="hn-row"><h3 style="margin:0">Все записки</h3><button type="button" data-act="notes.new"${locked}>＋ Новая</button></div><div class="hn-list">${rows||(m.loading?'Загружаю…':'Пока нет сохранённых записок.')}</div></article>
    <article class="card"><h3 style="margin:0">Подписка на записки</h3><p class="small muted">${esc(m.mail)}</p><p class="small muted">Общая рассылка не используется. Публикация на сайте сама по себе письмо не отправляет.</p><button type="button" data-act="go" data-to="/site/mail">Открыть «Почту»</button></article></div>
    <article class="card"><div class="hn-row"><h3 style="margin:0">${n.id?'Редактор записки':'Новая записка'}</h3><button type="button" data-act="notes.preview" aria-pressed="${!!m.preview}"${locked}>${m.preview?'Вернуться к тексту':'Предпросмотр'}</button></div><p class="hn-status small" role="status">${esc(hint)}</p>${m.preview?preview:edit}</article></div></section>`,
    after:()=>{const f=document.querySelector('#hn-editor');if(f)f.oninput=()=>{capture(m,new FormData(f));if(!m.conflict)document.querySelector('.hn-status').textContent='Есть несохранённые изменения';};}};
}
const discard=m=>!m.dirty||ask('В записке есть несохранённые изменения. Не сохранять?','Не сохранять');
acts['notes.new']=async()=>{const m=s;if(m&&!m.saving&&await discard(m)&&m===s)choose(m);};
acts['notes.select']=async(d)=>{const m=s;if(m&&!m.saving&&m.note.id!==d.id&&await discard(m)&&m===s){const n=m.rows.find(x=>x.id===d.id);if(n)choose(m,n);}};
acts['notes.preview']=()=>{if(s&&!s.saving)s.preview=!s.preview;};
acts['notes.reload']=async()=>{const m=s;if(!m||m.saving)return false;try{
  if(m.conflict&&await discard(m)&&m===s){m.rows=await m.api.listNotes();choose(m,m.rows.find(x=>x.id===m.note.id)||blank());}
  watch(m);audience(m,app().store.auth.currentUser);
}catch(e){m.loading=false;m.err=errorText(e);}draw(true);return false;};
acts['notes.delete']=async()=>{
  const m=s,n=m?.note;if(!n?.id||m.saving||n.status!=='draft')return false;
  if(!await ask('Удалить этот черновик из Мастерской и админки сайта?','Удалить черновик')||m!==s)return false;
  m.saving=true;draw(true);
  try{await m.api.deleteNote(n.id,{expectedUpdatedAt:n.updatedAt});if(m===s){m.rows=m.rows.filter(x=>x.id!==n.id);choose(m);toast('Черновик удалён');}}
  catch(e){m.err=errorText(e);toast(m.err);}
  finally{m.saving=false;}
};
forms['notes.save']=async(d,f,e)=>{
  const m=s;if(!m||m.saving||m.loading)return;
  capture(m,d);const n={...m.note},action=e.submitter?.value||'save';
  let status=n.status,publishAt=n.publishAt;
  if(m.conflict){toast('Обновите записку: на сервере новая версия.');return;}
  if(action==='schedule'){
    const at=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(m.stamp)?Date.parse(m.stamp+':00+03:00'):NaN;
    if(!Number.isFinite(at)||at<=Date.now()){toast('Укажите будущие дату и время по Москве');f.elements.stamp.focus();return;}
    status='scheduled';publishAt=new Date(at).toISOString();
    if(n.status!=='draft'&&!due(n)&&!await ask('Скрыть записку до нового времени публикации?','Перенести'))return;
  }else if(action==='now'){
    if(!await ask(m.settings?.visible===true?'Показать записку читательницам сейчас?':'Подготовить записку к показу? Пока «Высотка» скрыта, читательницы её не увидят.','Подтвердить'))return;
    status='published';publishAt=null;
  }else if(action==='cancel'){
    if(!await ask(due(n)?'Отменить публикацию и оставить черновик?':'Скрыть записку и вернуть в черновики?','Вернуть в черновики'))return;
    status='draft';publishAt=null;
  }else if(status==='scheduled'&&!due(n))status='published';
  if(m!==s||m.saving)return;
  if(status==='draft'&&!n.title.trim()&&!n.text.trim()){toast('Введите заголовок или текст');return;}
  if(status!=='draft'&&(!n.title.trim()||!n.text.trim())){toast('Для публикации нужны и заголовок, и текст');return;}
  m.saving=true;draw(true);
  try{
    const item=await m.api.saveNote({id:n.id||crypto.randomUUID(),title:n.title,text:n.text,status,publishAt},{expectedUpdatedAt:n.updatedAt});
    if(m===s){m.rows=[item,...m.rows.filter(x=>x.id!==item.id)];choose(m,item);m.err='';toast(action==='schedule'?'Публикация запланирована':action==='cancel'?'Записка снова в черновиках':'Записка сохранена');}
  }catch(err){m.err=errorText(err);toast(m.err);}
  finally{m.saving=false;if(m===s)draw(true);}
};
export { houseNotesView, notesDirty };
