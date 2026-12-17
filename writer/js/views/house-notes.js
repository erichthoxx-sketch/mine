import { esc, acts, forms, toast, ask, openSheet } from '../../../js/ui.js';
import { openHouseStore } from '../../../js/house-notes.js';
import { loadSiteRaw, loadMailCfg, mailCall } from '../../../js/sitepub.js';
import { siteTabs } from './mail.js';
import { renderNoteBody, compressNoteImage } from '../../../js/house-note-content.js';
let s;
const app=()=>window.__app;
const blank=()=>({id:'',title:'',text:'',status:'draft',publishAt:null,updatedAt:null});
const active=()=>app()?.ui?.route==='/site/notes';
const focused=()=>document.activeElement?.matches?.('#hn-editor input,#hn-editor textarea');
const draw=(force=false)=>{if(active()&&(force||(!focused()&&!s?.mediaBusy&&!s?.imagePick)))app().rerender();};
const due=(n)=>n.status==='scheduled'&&Date.parse(n.publishAt)>Date.now();
const status=(n)=>n.status==='draft'?'Черновик':due(n)?'Запланирована':'Готова к показу';
const msk=(iso)=>Number.isFinite(Date.parse(iso))?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(iso))+' мск':'';
const datetime=(iso)=>Number.isFinite(Date.parse(iso))?new Date(Date.parse(iso)+10800000).toISOString().slice(0,16):'';
const notesDirty=()=>!!(s?.dirty||s?.saving);
const errorText=e=>e?.code==='permission-denied'?'Нет доступа к запискам. Проверьте вход и настройки синхронизации.':(e?.message||'Синхронизация недоступна.');
const choose=(m,n=blank())=>{m.note={...n};m.stamp=due(n)?datetime(n.publishAt):'';m.dirty=false;m.conflict=false;m.preview=false;m.imagePick=null;};
if(typeof window!=='undefined'){
  window.addEventListener('beforeunload',e=>{if(notesDirty()){e.preventDefault();e.returnValue='';}});
  window.addEventListener('focus',()=>{if(!s?.imagePick)draw();else {const m=s,p=m.imagePick;setTimeout(()=>{if(s===m&&m.imagePick===p)m.imagePick=null;},800);}});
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
.hn-tools{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px;padding:8px 0;border-bottom:1px solid var(--border,#8884)}
.hn-tools button{min-height:44px;padding:6px 9px;white-space:normal;font-size:13px}
.hn-editor-count{text-align:right;font-size:12px;margin:4px 0;overflow-wrap:anywhere}
.hn-preview{white-space:normal;overflow-wrap:anywhere}
.hn-preview figure{margin:1em 0;max-width:100%}
.hn-preview img,.hn-preview iframe,.hn-preview video{display:block;max-width:100%;height:auto}
.hn-preview img{max-height:420px;object-fit:contain}
.hn-preview iframe,.hn-preview video{width:min(100%,560px);aspect-ratio:16/9;border:0}
.hn-preview blockquote{margin:1em 0;padding-inline-start:1em;border-inline-start:3px solid currentColor}
.hn-preview pre{white-space:pre-wrap}
</style>`;
const capture=(m,d)=>{m.note.title=String(d.get('title')||'');m.note.text=String(d.get('text')||'');m.stamp=String(d.get('stamp')||'');m.dirty=true;};
function houseNotesView(a){
  const m=connect(a.store), head=siteTabs('notes');
  if(!m)return {html:`<section class="links-page">${head}<p class="muted">Для общих записок войдите в аккаунт. Пробный режим не меняет сайт.</p></section>`};
  const n=m.note, locked=m.saving?' disabled':'', toolLock=m.saving||m.mediaBusy?' disabled':'', released=n.status!=='draft';
  const hint=m.conflict?'На другом устройстве появилась новая версия. Скопируйте свой текст и обновите записку.':m.saving?'Сохраняю…':m.dirty?'Есть несохранённые изменения':n.id?status(n):'Новый черновик';
  const visibility=m.settings?.visible===false?'«Высотка» скрыта. Готовая записка будет видна только после открытия раздела.':m.settings?.visible===true?'«Высотка» открыта. Готовые записки видны читательницам.':'Видимость раздела настраивается в админке сайта.';
  const rows=[...m.rows].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).map(x=>`<button type="button" data-act="notes.select" data-id="${esc(x.id)}" aria-current="${x.id===n.id}"${locked}><strong>${esc(x.title||'Без названия')}</strong><small>${status(x)}${x.publishAt?' · '+esc(msk(x.publishAt)):''}</small></button>`).join('');
  const edit=`<form id="hn-editor" data-form="notes.save" novalidate>
    <label for="hn-title">Заголовок</label><input id="hn-title" name="title" maxlength="160" value="${esc(n.title)}" autocomplete="off"${locked}>
    <label for="hn-text">Текст записки</label>
    ${editorTools(toolLock)}
    <textarea id="hn-text" name="text" maxlength="${NOTE_LIMIT}" aria-describedby="hn-format-help hn-count"${locked}>${esc(n.text)}</textarea>
    <p class="hn-editor-count muted" id="hn-count">${countText(n.text)}</p>
    <p class="small muted" id="hn-format-help">Выделите фразу и выберите формат. Картинку можно загрузить или вставить ссылкой. Видео добавляется ссылкой; итоговый вид — в предпросмотре.</p>
    <div class="hn-actions"><button type="submit" class="primary" value="save"${locked||(m.loading?' disabled':'')}>${released?'Сохранить изменения':'Сохранить черновик'}</button>${released?`<button type="submit" value="cancel"${locked}>${due(n)?'Снять с расписания':'Вернуть в черновики'}</button>`:`<button type="submit" value="now"${locked}>Опубликовать сейчас</button>`}</div>
    <label for="hn-time">Время публикации по Москве</label><input id="hn-time" name="stamp" type="datetime-local" value="${esc(m.stamp)}"${locked}>
    <div class="hn-actions"><button type="submit" value="schedule"${locked}>${due(n)?'Изменить время':'Запланировать'}</button>${n.id&&!released?`<button type="button" data-act="notes.delete"${locked}>Удалить черновик</button>`:''}</div>
    <p class="small muted">${esc(visibility)} Для публикации не нужно держать Мастерскую открытой.</p></form>`;
  const preview=`<h3>${esc(n.title||'Без названия')}</h3><div class="hn-preview">${renderNoteBody(n.text)||'Здесь появится текст записки.'}</div>`;
  return {html:`<section class="links-page">${css}${head}<p class="muted">«Записки» — рабочее название. Здесь черновики, расписание и отдельная аудитория.</p>${m.err?`<p class="down" role="alert">${esc(m.err)}</p>`:''}
    <div class="hn-grid"><div><article class="card"><div class="hn-row"><h3 style="margin:0">Все записки</h3><button type="button" data-act="notes.new"${locked}>＋ Новая</button></div><div class="hn-list">${rows||(m.loading?'Загружаю…':'Пока нет сохранённых записок.')}</div></article>
    <article class="card"><h3 style="margin:0">Подписка на записки</h3><p class="small muted">${esc(m.mail)}</p><p class="small muted">Общая рассылка не используется. Публикация на сайте сама по себе письмо не отправляет.</p><button type="button" data-act="go" data-to="/site/mail">Открыть «Почту»</button></article></div>
    <article class="card"><div class="hn-row"><h3 style="margin:0">${n.id?'Редактор записки':'Новая записка'}</h3><button type="button" data-act="notes.preview" aria-pressed="${!!m.preview}"${locked}>${m.preview?'Вернуться к тексту':'Предпросмотр'}</button></div><p class="hn-status small" role="status">${esc(hint)}</p>${m.preview?preview:edit}</article></div></section>`,
    after:()=>{const f=document.querySelector('#hn-editor');if(f)wireEditor(m,f);}};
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
  if(m.mediaBusy){toast('Подождите, картинка ещё обрабатывается.');return;}
  capture(m,d);const n={...m.note},action=e.submitter?.value||'save';
  if(n.text.length>NOTE_LIMIT){toast('Текст и изображения превышают лимит записки. Ничего не сохранено.');return;}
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
const NOTE_LIMIT=60000;
const countText=t=>`${String(t||'').length.toLocaleString('ru-RU')} из ${NOTE_LIMIT.toLocaleString('ru-RU')} знаков вместе с материалами`;
const tools=[
  ['h2','Заголовок','Заголовок'],['bold','Жирный','Жирный текст'],['italic','Курсив','Курсив'],
  ['list','Список','Маркированный список'],['numbered','1. Список','Нумерованный список'],['quote','Цитата','Цитата'],
  ['link','Ссылка','Добавить ссылку'],['upload','Загрузить фото','Загрузить фото с устройства'],
  ['image','Фото по ссылке','Вставить фото по ссылке'],['video','Видео по ссылке','Вставить видео по ссылке']
];
const prompts={link:'Ссылка',image:'Фото по ссылке',video:'Видео по ссылке'};
const editorTools=(locked)=>`<div class="hn-tools" role="group" aria-label="Форматирование записки">
  ${tools.map(([key,label,desc])=>`<button type="button" data-act="notes.format" data-key="${key}" aria-label="${desc}"${locked}>${label}</button>`).join('')}
  <input id="hn-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden aria-label="Выбрать файл картинки">
  </div>`;
function wireEditor(m,f){
  f.oninput=(e)=>{
    if(e.target.id==='hn-photo')return;
    capture(m,new FormData(f));
    const k=document.querySelector('.hn-status');
    if(k&&!m.conflict)k.textContent='Есть несохранённые изменения';
    const c=document.getElementById('hn-count');if(c)c.textContent=countText(m.note.text);
  };
  // Toolbar buttons don't steal the current selection on mouse down; keyboard navigation still works.
  f.querySelector('.hn-tools').onmousedown=e=>{if(e.target.closest('button'))e.preventDefault();};
  const image=f.querySelector('#hn-photo');
  image.onchange=()=>{const p=m.imagePick,file=image.files?.[0];m.imagePick=null;image.value='';if(file&&p)void addImage(m,p,file);};
  image.oncancel=()=>{m.imagePick=null;draw();};
  const text=f.elements.text;
  text.onkeydown=(e)=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&['b','i'].includes(e.key.toLowerCase())){e.preventDefault();void acts['notes.format']({key:e.key.toLowerCase()==='b'?'bold':'italic'});}};
}
function selection(m){
  const el=document.getElementById('hn-text');
  if(!el)return null;
  const from=el.selectionStart,to=el.selectionEnd;
  return {note:m.note,text:el.value,from,to,selected:el.value.slice(from,to)};
}
function stillCurrent(m,p){
  const el=document.getElementById('hn-text');
  return active()&&s===m&&m.note===p.note&&!m.saving&&el?.value===p.text ? el : null;
}
function replaceSelection(m,p,value,{start=p.from,end=p.to,selectStart=value.length,selectEnd=value.length}={}){
  const el=stillCurrent(m,p);
  if(!el){toast('Записка или текст изменились. Выберите место и повторите вставку.');return false;}
  if(el.value.length-(end-start)+value.length>NOTE_LIMIT){toast('Не хватает места в записке. Текст не изменён.');return false;}
  el.setRangeText(value,start,end,'end');
  el.focus({preventScroll:true});el.setSelectionRange(start+selectStart,start+selectEnd);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
}
const blockAround=(p,content)=>(
  (p.from>0&&!p.text.slice(0,p.from).endsWith('\n\n')?(p.text[p.from-1]==='\n'?'\n':'\n\n'):'')
  +content+
  (p.to<p.text.length&&!p.text.slice(p.to).startsWith('\n\n')?(p.text[p.to]==='\n'?'\n':'\n\n'):'\n')
);
function safeLink(raw){
  const u=new URL(String(raw||'').trim());
  if(u.protocol!=='https:'||u.username||u.password)throw Error('Нужна обычная ссылка, начинающаяся с https://.');
  return u.href.replaceAll('(','%28').replaceAll(')','%29');
}
const cleanLabel=(t,fallback)=>String(t||'').replace(/[\[\]\r\n]/g,' ').trim().slice(0,160)||fallback;
async function addImage(m,p,file){
  if(m.mediaBusy||!stillCurrent(m,p)){toast('Выберите место в записке заново.');return;}
  const front=blockAround(p,'![Иллюстрация к записке]()').length;
  const remaining=NOTE_LIMIT-(p.text.length-(p.to-p.from))-front;
  if(remaining<1500){toast('Для фото не хватает места. Попробуйте добавить его по ссылке.');return;}
  m.mediaBusy=true;const c=document.getElementById('hn-count');if(c)c.textContent='Подготавливаю фото…';
  try{
    const url=await compressNoteImage(file,remaining);
    if(!/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url))throw Error('Не удалось подготовить фото.');
    replaceSelection(m,p,blockAround(p,`![Иллюстрация к записке](${url})`));
  }catch(e){toast(e?.message||'Не удалось обработать фото. Текст не изменён.');}
  finally{m.mediaBusy=false;const c=document.getElementById('hn-count');if(s===m&&c)c.textContent=countText(m.note.text);if(s===m&&m.note!==p.note)draw();}
}
acts['notes.format']=(d)=>{
  const m=s;if(!m||m.saving||m.mediaBusy)return false;
  const p=selection(m);if(!p)return false;
  const key=d.key;
  if(key==='upload'){const f=document.getElementById('hn-photo');if(f){m.imagePick=p;f.click();}return false;}
  if(Object.hasOwn(prompts,key)){
    const labelHeading=key==='image'?'Описание для тех, кто не видит изображение':key==='video'?'Подпись к видео':'Текст ссылки';
    const label=cleanLabel(p.selected,'');
    openSheet(prompts[key],`<label for="hn-insert-url">HTTPS-адрес</label><input id="hn-insert-url" type="url" name="url" placeholder="https://" required><label for="hn-insert-label">${labelHeading}</label><input id="hn-insert-label" name="label" maxlength="160" value="${esc(label)}">`,async fd=>{
      const url=safeLink(fd.get('url'));
      const label=cleanLabel(fd.get('label'),key==='image'?'Иллюстрация к записке':key==='video'?'Видео':new URL(url).hostname);
      const raw=key==='image'?`![${label}](${url})`:key==='video'?`@[${label}](${url})`:`[${label}](${url})`;
      // Focus is restored after the dialog closes.
      replaceSelection(m,p,key==='link'?raw:blockAround(p,raw));
    },{submitText:'Вставить'});
    return false;
  }
  if(key==='bold'||key==='italic'){
    const mark=key==='bold'?'**':'*',word=p.selected||'текст';
    replaceSelection(m,p,mark+word+mark,{selectStart:mark.length,selectEnd:mark.length+word.length});
    return false;
  }
  if(['h2','list','numbered','quote'].includes(key)){
    const start=p.text.lastIndexOf('\n',p.from-1)+1;
    const after=p.text.indexOf('\n',p.to);
    const end=after===-1?p.text.length:after;
    const prefix=key==='h2'?'## ':key==='list'?'- ':key==='numbered'?'1. ':'> ';
    const lines=p.text.slice(start,end)||({'h2':'Заголовок','list':'Пункт','numbered':'Пункт','quote':'Цитата'})[key];
    replaceSelection(m,p,lines.split('\n').map((line,i)=>(key==='numbered'?`${i+1}. `:prefix)+line).join('\n'),{start,end});
  }
  return false;
};
export { houseNotesView, notesDirty };
