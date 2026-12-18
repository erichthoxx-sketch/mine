import { esc, acts, forms, toast, ask, openSheet } from '../../../js/ui.js';
import { openHouseStore } from '../../../js/house-notes.js';
import { loadSiteRaw, loadMailCfg, mailCall } from '../../../js/sitepub.js';
import { siteTabs } from './mail.js';
import { renderNoteBody, compressNoteImage, NOTE_LIMIT } from '../../../js/house-note-content.js';
import * as drive from '../drive.js';
import { noteEditorValue, noteEditorHTML, notePlainLength, noteArchiveHTML } from '../note-rich.js';
let s;
const app=()=>window.__app;
const blank=()=>({id:'',title:'',text:'',status:'draft',publishAt:null,updatedAt:null});
const active=()=>app()?.ui?.route==='/site/notes';
const focused=()=>document.activeElement?.matches?.('#hn-editor input,#hn-text');
const draw=(force=false)=>{if(active()&&(force||(!focused()&&!s?.mediaBusy&&!s?.imagePick&&!document.getElementById('sheet')?.open)))app().rerender();};
const due=(n)=>n.status==='scheduled'&&Date.parse(n.publishAt)>Date.now();
const status=(n)=>n.status==='draft'?'Черновик':due(n)?'Запланирована':'Готова к показу';
const msk=(iso)=>Number.isFinite(Date.parse(iso))?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(iso))+' мск':'';
const datetime=(iso)=>Number.isFinite(Date.parse(iso))?new Date(Date.parse(iso)+10800000).toISOString().slice(0,16):'';
const notesDirty=()=>!!(s?.dirty||s?.saving);
const errorText=e=>e?.code==='permission-denied'?'Нет доступа к запискам. Проверьте вход и настройки синхронизации.':(e?.message||'Синхронизация недоступна.');
const choose=(m,n=blank())=>{m.note={...n};m.stamp=due(n)?datetime(n.publishAt):'';m.dirty=false;m.conflict=false;m.preview=false;m.imagePick=null;m.range=null;};
const driveBadge=m=>{
  const snap=m.drive?.[m.note.id];
  if(!snap||snap.empty)return 'Первую копию на Google Диске можно создать по кнопке.';
  if(snap.busy)return 'Сохраняю копию на Google Диск…';
  if(snap.error)return snap.error;
  return snap.updatedAt===m.note.updatedAt&&!m.dirty?'Копия на Google Диске сохранена.':'На Диске предыдущая версия.';
};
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
#hn-editor input{width:100%;box-sizing:border-box;font-size:16px}
#hn-text{background:var(--paper,#fff);color:var(--ink,#272222);box-sizing:border-box;
  min-height:clamp(310px,62vh,680px);padding:clamp(16px,4vw,46px);border:1px solid var(--border,#8885);
  border-radius:9px;font:18px/1.72 Georgia,'Times New Roman',serif;overflow-wrap:anywhere;white-space:pre-wrap}
#hn-text:focus{outline:2px solid var(--accent,#755362);outline-offset:2px}
#hn-text:empty:before{content:attr(data-placeholder);color:#797379;pointer-events:none}
#hn-text .hn-video-placeholder{white-space:normal;background:var(--bg,#f5f2ef);padding:13px;border:1px solid var(--border,#8885);border-radius:6px}
#hn-text figure{user-select:all;cursor:default}
#hn-text:focus{caret-color:currentColor}
.hn-tools button[aria-pressed=true]{background:var(--accent,#755362);color:white}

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
const capture=(m,d)=>{m.note.title=String(d.get('title')||'');m.stamp=String(d.get('stamp')||'');m.dirty=true;};
function houseNotesView(a){
  const m=connect(a.store), head=siteTabs('notes');
  if(!m)return {html:`<section class="links-page">${head}<p class="muted">Для общих записок войдите в аккаунт. Пробный режим не меняет сайт.</p></section>`};
  const n=m.note, locked=m.saving?' disabled':'', toolLock=m.saving||m.mediaBusy?' disabled':'', released=n.status!=='draft';
  const hint=m.conflict?'На другом устройстве появилась новая версия. Скопируйте свой текст и обновите записку.':m.saving?'Сохраняю…':m.dirty?'Есть несохранённые изменения':n.id?status(n):'Новый черновик';
  const visibility=m.settings?.visible===false?'«Высотка» скрыта. Готовая записка будет видна только после открытия раздела.':m.settings?.visible===true?'«Высотка» открыта. Готовые записки видны читательницам.':'Видимость раздела настраивается в админке сайта.';
  const rows=[...m.rows].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).map(x=>`<button type="button" data-act="notes.select" data-id="${esc(x.id)}" aria-current="${x.id===n.id}"${locked}><strong>${esc(x.title||'Без названия')}</strong><small>${status(x)}${x.publishAt?' · '+esc(msk(x.publishAt)):''}</small></button>`).join('');
  const edit=`<form id="hn-editor" data-form="notes.save" novalidate>
    <label for="hn-title">Заголовок</label><input id="hn-title" name="title" maxlength="160" value="${esc(n.title)}" autocomplete="off"${locked}>
    <label id="hn-text-label">Текст записки</label>
    ${editorTools(toolLock)}
    <div id="hn-text" class="hn-preview" contenteditable="${!m.saving}" role="textbox" aria-multiline="true" aria-labelledby="hn-text-label" aria-describedby="hn-format-help hn-count" spellcheck="true" lang="ru" data-placeholder="Начните писать…">${noteEditorHTML(n.text)}</div>
    <p class="hn-editor-count muted" id="hn-count"></p>
    <p class="small muted" id="hn-format-help">Оформление видно прямо в тексте. Фото можно загрузить или вставить ссылкой, видео — добавить по ссылке.</p>
    <div class="hn-actions"><button type="submit" class="primary" value="save"${locked||(m.loading?' disabled':'')}>${released?'Сохранить изменения':'Сохранить черновик'}</button>${released?`<button type="submit" value="cancel"${locked}>${due(n)?'Снять с расписания':'Вернуть в черновики'}</button>`:`<button type="submit" value="now"${locked}>Опубликовать сейчас</button>`}</div>
    <div class="hn-actions"><button type="button" data-act="notes.drive"${!n.id||m.saving||m.drive?.[n.id]?.busy?' disabled':''}>Сохранить копию на Диск</button>${m.drive?.[n.id]?.url?`<a href="${esc(m.drive[n.id].url)}" target="_blank" rel="noopener">Открыть копию ↗</a>`:''}</div>
    <p class="small muted">${esc(driveBadge(m))} В архив уходит закрытая копия, не публикация.</p>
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
  if(m.drive?.[m.note.id]?.busy){toast('Дождитесь завершения копии на Диске.');return;}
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
    if(m===s){m.rows=[item,...m.rows.filter(x=>x.id!==item.id)];choose(m,item);m.err='';if(app().ctx().settings.wBooksFolder)void driveCopy(m,item,app().ctx().settings.wBooksFolder);toast(action==='schedule'?'Публикация запланирована':action==='cancel'?'Записка снова в черновиках':'Записка сохранена');}
  }catch(err){m.err=errorText(err);toast(m.err);}
  finally{m.saving=false;if(m===s)draw(true);}
};

async function driveCopy(m,n,rootId,withPrompt=false){
  const ledger=m.drive??=Object.create(null);
  if(ledger[n.id]?.busy)return;
  const prev=ledger[n.id]||{};
  ledger[n.id]={...prev,busy:true,error:''};draw();
  try{
    if(withPrompt)await drive.ensureToken();
    else if(!drive.hasFreshToken()){
      ledger[n.id]={...prev,busy:false,error:'Текст сохранён. Чтобы проверить и обновить копию, нажмите «Сохранить копию на Диск».'};
      return;
    }
    const f=await drive.saveHouseArchiveCopy({id:n.id,title:n.title,html:noteArchiveHTML(n),rootId,noteRevision:n.updatedAt,updateOnly:!withPrompt});
    if(f===null&&!withPrompt){ledger[n.id]={empty:true};return;}
    if(!f?.id)throw Error('Диск не подтвердил сохранение.');
    ledger[n.id]={updatedAt:n.updatedAt,url:'https://drive.google.com/open?id='+encodeURIComponent(f.id)};
    if(withPrompt)toast('Копия на Диске сохранена');
  }catch(e){
    ledger[n.id]={...prev,busy:false,error:'Записка сохранена в Мастерской. Копия на Диске не обновлена. '+(e?.message||'Диск недоступен.')};
    if(withPrompt)toast(ledger[n.id].error);
  }finally{if(s===m)draw();}
}
acts['notes.drive']=async()=>{
  const m=s;if(!m?.note.id||m.saving)return false;
  if(m.dirty){toast('Сначала сохраните изменения в записке, затем сделайте копию.');return false;}
  await driveCopy(m,{...m.note},app().ctx().settings.wBooksFolder,true);
  return false;
};
const tools=[
  ['p','Абзац','Обычный текст'],['h2','Заголовок','Заголовок'],['bold','Жирный','Жирный текст'],
  ['italic','Курсив','Курсив'],['list','Список','Маркированный список'],['numbered','1. Список','Нумерованный список'],
  ['quote','Цитата','Цитата'],['link','Ссылка','Добавить ссылку'],['upload','Загрузить фото','Загрузить фото с устройства'],
  ['image','Фото по ссылке','Вставить фото по ссылке'],['video','Видео по ссылке','Вставить видео по ссылке']
];
const prompts={link:'Ссылка',image:'Фото по ссылке',video:'Видео по ссылке'};
const editorTools=(locked)=>`<div class="hn-tools" role="group" aria-label="Форматирование записки">
  ${tools.map(([key,label,desc])=>`<button type="button" data-act="notes.format" data-key="${key}" aria-label="${desc}"${['bold','italic','list','numbered'].includes(key)?' aria-pressed="false"':''}${locked}>${label}</button>`).join('')}
  <input id="hn-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden aria-label="Выбрать файл картинки">
  </div>`;
const cmds={bold:'bold',italic:'italic',list:'insertUnorderedList',numbered:'insertOrderedList'};
function updateCount(el){
  const c=document.getElementById('hn-count');if(c)c.textContent=notePlainLength(el).toLocaleString('ru-RU')+' знаков';
}
function remember(m,el){
  const sel=window.getSelection();
  if(sel?.rangeCount&&el.contains(sel.anchorNode)&&el.contains(sel.focusNode)){
    m.range=sel.getRangeAt(0).cloneRange();
    for(const [key,cmd] of Object.entries(cmds))
      el.closest('form')?.querySelector('[data-key="'+key+'"]')?.setAttribute('aria-pressed',String(document.queryCommandState(cmd)));
  }
}
function saveBody(m,el){
  const t=noteEditorValue(el);
  m.note.text=t;m.dirty=true;remember(m,el);updateCount(el);
  const k=document.querySelector('.hn-status');
  if(k&&!m.conflict)k.textContent=t.length>NOTE_LIMIT?'Текст и изображения превышают лимит записки.':'Есть несохранённые изменения';
}
function wireEditor(m,f){
  const el=f.querySelector('#hn-text'), image=f.querySelector('#hn-photo');
  updateCount(el);m.range=null;
  f.oninput=e=>{
    if(e.target===el){saveBody(m,el);return;}
    if(e.target===image)return;
    capture(m,new FormData(f));
    const k=document.querySelector('.hn-status');if(k&&!m.conflict)k.textContent='Есть несохранённые изменения';
  };
  f.querySelector('.hn-tools').onmousedown=e=>{if(e.target.closest('button')){remember(m,el);e.preventDefault();}};
  el.onmouseup=el.onkeyup=()=>remember(m,el);
  el.onblur=()=>remember(m,el);
  el.onbeforeinput=e=>{if(e.inputType==='insertFromDrop')e.preventDefault();};
  el.ondrop=e=>e.preventDefault();
  el.onpaste=e=>{
    e.preventDefault();
    const file=[...(e.clipboardData?.files||[])].find(x=>x.type.startsWith('image/'));
    if(file){const p=selection(m);if(p)void addImage(m,p,file);return;}
    const plain=e.clipboardData?.getData('text/plain');
    if(plain)document.execCommand('insertText',false,plain.slice(0,NOTE_LIMIT));
  };
  el.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&['b','i'].includes(e.key.toLowerCase())){
      e.preventDefault();remember(m,el);acts['notes.format']({key:e.key.toLowerCase()==='b'?'bold':'italic'});
    }
  };
  image.onchange=()=>{const p=m.imagePick,file=image.files?.[0];m.imagePick=null;image.value='';if(file&&p)void addImage(m,p,file);};
  image.oncancel=()=>{m.imagePick=null;};
}
function selection(m){
  const el=document.getElementById('hn-text');if(!el)return null;
  remember(m,el);
  const r=m.range?.cloneRange()||document.createRange();
  if(!m.range||!el.contains(r.commonAncestorContainer)){r.selectNodeContents(el);r.collapse(false);}
  return {note:m.note,text:m.note.text,range:r,el,selected:r.toString()};
}
function restore(m,p){
  if(!active()||s!==m||m.note!==p.note||m.note.text!==p.text||m.saving||!p.el.isConnected||!p.el.contains(p.range.commonAncestorContainer))return false;
  p.el.focus({preventScroll:true});const sel=window.getSelection();sel.removeAllRanges();sel.addRange(p.range);return true;
}
function insert(m,p,tag,url,label){
  if(!restore(m,p)){toast('Текст изменился. Выберите место и повторите вставку.');return false;}
  if(m.note.text.length+url.length+label.length+180>NOTE_LIMIT){toast('Не хватает места в записке.');return false;}
  if(tag==='link'){
    if(p.range.collapsed){
      const a=document.createElement('a');a.href=url;a.textContent=label;
      document.execCommand('insertHTML',false,a.outerHTML);
    }else if(label!==p.selected){
      const a=document.createElement('a');a.href=url;a.textContent=label;
      document.execCommand('insertHTML',false,a.outerHTML);
    }else document.execCommand('createLink',false,url);
  }else{
    const html=noteEditorHTML('HN2\n'+JSON.stringify([[tag,url,label]]));
    document.execCommand('insertHTML',false,html+'<p><br></p>');
  }
  saveBody(m,p.el);return true;
}
function safeLink(raw){
  const u=new URL(String(raw||'').trim());
  if(u.protocol!=='https:'||u.username||u.password)throw Error('Нужна обычная ссылка, начинающаяся с https://.');
  return u.href;
}
async function addImage(m,p,file){
  if(m.mediaBusy||!p.el.isConnected)return;
  m.mediaBusy=true;const c=document.getElementById('hn-count');if(c)c.textContent='Подготавливаю фото…';
  try{
    const url=await compressNoteImage(file,NOTE_LIMIT-m.note.text.length-180);
    if(!/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url))throw Error('Не удалось подготовить фото.');
    insert(m,p,'img',url,'Иллюстрация к записке');
  }catch(e){toast(e?.message||'Не удалось обработать фото. Текст не изменён.');}
  finally{m.mediaBusy=false;if(s===m)updateCount(p.el);}
}
acts['notes.format']=({key})=>{
  const m=s;if(!m||m.saving||m.mediaBusy)return false;
  const p=selection(m);if(!p)return false;
  if(key==='upload'){const f=document.getElementById('hn-photo');if(f){m.imagePick=p;f.click();}return false;}
  if(Object.hasOwn(prompts,key)){
    openSheet(prompts[key],`<label for="hn-insert-url">HTTPS-адрес</label><input id="hn-insert-url" type="url" name="url" placeholder="https://" required><label for="hn-insert-label">${key==='image'?'Описание фотографии':'Подпись'}</label><input id="hn-insert-label" name="label" maxlength="160" value="${esc(p.selected.slice(0,160))}">`,async fd=>{
      const url=safeLink(fd.get('url'));
      const label=String(fd.get('label')||'').trim()||(key==='image'?'Иллюстрация к записке':key==='video'?'Видео':new URL(url).hostname);
      // Focus/selection are restored after the sheet closes.
      setTimeout(()=>insert(m,p,key==='image'?'img':key,url,label),0);
    },{submitText:'Вставить'});
    return false;
  }
  if(restore(m,p)){
    if(Object.hasOwn(cmds,key))document.execCommand(cmds[key]);
    else if(['p','h2','quote'].includes(key))document.execCommand('formatBlock',false,key==='quote'?'blockquote':key);
    saveBody(m,p.el);
  }
  return false;
};
export { houseNotesView, notesDirty };
