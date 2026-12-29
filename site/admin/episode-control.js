import { matches, banner, readerBlob, playEpisode } from '../episode.js';
import { release } from '../episode-version.js';

// Только для автора. Импорт и просмотр не меняют публичную копию.
export function episodeStore(db,F,auth) {
  const personal=()=>F.doc(db,'users',auth.currentUser.uid,'site_episodes','episode01');
  const pub=F.doc(db,'site','episode01');
  const home=F.doc(db,'site_house_settings','main');
  return {
    async read(){
      const [a,b]=await Promise.all([F.getDocFromServer(personal()),F.getDocFromServer(pub)]);
      return {data:a.data(),live:b.exists()};
    },
    async install(data){
      const privateRef=personal();
      await F.runTransaction(db,async t=>{
        if((await t.get(pub)).exists())throw Error('conflict');
        t.set(privateRef,{edition:data.edition,key:data.key});
      });
    },
    async toggle(open){
      const privateRef=personal();
      await F.runTransaction(db,async t=>{
        const current=await t.get(pub);
        if(!open){t.delete(pub);return}
        if(current.exists() || (await t.get(home)).data()?.visible!==true)throw Error('conflict');
        const data=(await t.get(privateRef)).data();
        if(!matches(data))throw Error('version');
        t.set(pub,{edition:data.edition,key:data.key});
      });
    }
  };
}
export function localEpisodes(){
  let data, live=false;
  return {async read(){return {data,live}},async install(value){data=value},async toggle(v){live=v}};
}
export function episodeControls(h){
  const ep=h.episode;
  const disabled=h.busy||h.loading||!h.ready?' disabled':'';
  const live=ep?.live===true, installed=matches(ep?.data);
  const closed=h.settings?.visible!==true;
  const status=!ep?'Проверяем доступ…':ep.error?'Нет связи с хранилищем.':live?'Эпизод открыт':'Эпизод скрыт';
  const file=!installed&&!live&&ep&&!ep.error;
  return `<fieldset id="vn-admin"><legend>Визуальная новелла</legend>
    <p class="vn-status"><span>${status}</span><small>01 · ${release.version}</small></p>
    ${file?`<p class="note">Один раз выберите личный файл episode-admin.json. Игра останется скрытой. Файл нужен только вам.</p>
    <div class="links"><button type="button" class="btn line" data-act="vnImport"${disabled}>Подключить эпизод</button>
    <input id="vn-file" type="file" accept="application/json,.json" hidden></div>`:''}
    ${installed?`<p class="note">Проверить игру, не открывая ее читателям</p>
    <div class="links"><button type="button" class="btn line" data-act="vnMargo"${disabled}>За Марго</button>
    <button type="button" class="btn line" data-act="vnRoman"${disabled}>За Романа</button>
    <button type="button" class="btn line" data-act="vnBanner"${disabled}>Баннер</button></div>`:''}
    ${live || installed?`<p class="note">${live?'Если скрыть игру, книга и Дом останутся на сайте.':closed?'Сначала откройте раздел «Высотка». Игра останется скрытой до отдельного подтверждения.':'При открытии появятся баннер, обе роли и начало книги.'}</p>
    <button type="button" class="btn" data-act="vnToggle"${disabled||(!live&&closed?' disabled':'')}>${live?'Скрыть эпизод':'Открыть эпизод'}</button>`:''}
    <p class="note" role="status">${h.episodeFeedback||''}</p></fieldset>`;
}
export async function changeEpisode(S,render,action,file){
  const h=S.house,api=S.store.episodes;
  if(h.busy || h.loading || !h.ready || !api || !h.episode)return false;
  const live=h.episode.live===true;
  if(action==='toggle'){
    if(!live && h.settings?.visible!==true)return false;
    if(!confirm(live?'Скрыть игру и убрать входы на сайте?':'Открыть обе роли и начало книги всем читателям сайта?'))return false;
  }
  h.busy=true; h.episodeFeedback='Проверяем…';render();
  try{
    if(action==='file'){
      if(!file || file.size>1200 || live)throw Error('version');
      const data=JSON.parse(await file.text());
      if(!matches(data))throw Error('version');
      const [art]=await Promise.all([banner(data),readerBlob(data)]);
      if(S.house!==h)return false;
      await api.install({edition:data.edition,key:data.key});
      h.epCover=art;
      h.episodeFeedback='Эпизод подключен. Посмотреть его можете только вы.';
    }else if(action==='toggle'){
      if(!live)await Promise.all([banner(h.episode.data),readerBlob(h.episode.data)]);
      if(S.house!==h)return false;
      await api.toggle(!live);
      h.episodeFeedback=live?'Входы на сайте отключены.':'Игра доступна читателям.';
    }else{
      await playEpisode(h.episode.data,action,true);
      h.episodeFeedback='';
    }
    h.episode=await api.read();
  }catch(error){
    h.episodeFeedback=action==='file'?'Проверьте файл этой версии и подключение к интернету.':'Не удалось выполнить действие. Обновите страницу и проверьте состояние игры.';
    try{h.episode=await api.read()}catch{h.episode={error:true}}
  }finally{
    h.busy=false;
    if(S.house===h && S.tab==='house')render();
  }
  return false;
}
