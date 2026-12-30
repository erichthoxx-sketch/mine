// Материалы на статическом хосте запечатаны. Ссылка сама по себе не дает доступ.
import { release } from './episode-version.js';
import { firebaseConfig } from '../js/firebase-config.js';
import { mountLayout } from './episode-layout.js';
import { storyOf, readLink, sampleText, textAvailable } from './house-reading.js';
import { trackedEpisodeBlob, attachEpisodeGoals } from './episode-metrika.js';
import { setHeightFavicon } from './height-favicon.js';
import { formalEpisodeBlob } from './episode-copy.js';
import { transparentEpisodeMarkBlob } from './episode-mark.js';

const url = new URL(import.meta.url), roles = ['margo','roman'];
const publicPath = 'https://firestore.googleapis.com/v1/projects/' + firebaseConfig.projectId +
  '/databases/(default)/documents/site/episode01?key=' + encodeURIComponent(firebaseConfig.apiKey);
const decode = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const toHex = a => [...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,'0')).join('');
const check = async (buf,expected) => {
  if(toHex(await crypto.subtle.digest('SHA-256',buf))!==expected) throw Error('version');
};
export const matches = data => data?.edition===release.edition && /^[a-zA-Z0-9+/]{43}=$/.test(data.key || '');
async function readKey(){
  const r=await fetch(publicPath,{cache:'no-store',credentials:'omit'});
  if(!r.ok)return null;
  const {fields:f}=await r.json();
  const data={edition:f?.edition?.stringValue,key:f?.key?.stringValue};
  return matches(data) ? data : null;
}
async function openPart(data,kind){
  if(!matches(data))throw Error('version');
  const r=await fetch(new URL('./episode-'+kind+'.js'+url.search,url),{credentials:'omit'});
  if (!r.ok)throw Error('package');
  const raw=(await r.text()).trim();
  if(!raw.startsWith('//'))throw Error('format');
  return decryptPart(data,kind,raw.slice(2),release.hashes[kind]);
}
async function decryptPart(data,kind,payload,expected){
  if(!matches(data))throw Error('version');
  const sealed=decode(payload);
  await check(sealed,expected);
  const key=await crypto.subtle.importKey('raw',decode(data.key),'AES-GCM',false,['decrypt']);
  return crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.subarray(0,12),
    additionalData:new TextEncoder().encode(data.edition+'/'+kind)},key,sealed.subarray(12));
}
export async function banner(data){
  return JSON.parse(new TextDecoder().decode(await openPart(data,'art')));
}
export async function readerBlob(data){
  const payload=await openPart(data,'data');
  const stream=new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  await check(bytes,release.sha256);
  return new Blob([bytes],{type:'text/html;charset=utf-8'});
}
let player=null, epoch=0, failed=false;
export function closeEpisode(clear=true) {
  if(!player)return;
  const {dialog,objectURL,preview,detachGoals}=player;
  detachGoals?.();
  player=null;
  dialog.remove();
  if(objectURL)URL.revokeObjectURL(objectURL);
  document.documentElement.classList.remove('vn-playing');
  setHeightFavicon('player',false);
  if(!preview && clear){
    const path=new URL(location.href);
    path.searchParams.delete('episode');
    history.replaceState(null,'',path);
  }
}
export async function playEpisode(data,role,preview=false,source='',goal){
  if(player || !roles.includes(role))return;
  const dialog=document.createElement('dialog');
  dialog.className='vn-player';
  dialog.setAttribute('aria-label','Визуальная новелла');
  dialog.innerHTML='<header><button id="episode-close" type="button"></button><span>Визуальная новелла</span></header><p role="status">Открываем историю…</p>';
  const job=player={dialog,preview,objectURL:null};
  document.body.append(dialog);
  const close=dialog.querySelector('button');
  close.textContent=preview?'← В админку':'← На сайт';
  close.onclick=()=>closeEpisode();
  dialog.oncancel=e=>{e.preventDefault();closeEpisode()};
  document.documentElement.classList.add('vn-playing');
  dialog.showModal();
  setHeightFavicon('player',true);
  try{
    let blob=await readerBlob(data);
    if(job!==player)return;
    blob=await formalEpisodeBlob(blob).catch(()=>blob);
    if(job!==player)return;
    blob=await transparentEpisodeMarkBlob(blob).catch(()=>blob);
    if(job!==player)return;
    if(!preview && typeof goal==='function')blob=await trackedEpisodeBlob(blob).catch(()=>blob);
    if(job!==player)return;
    if(!preview && (await readKey())?.key!==data.key)throw Error('closed');
    if(job!==player)return;
    job.objectURL=URL.createObjectURL(blob);
    const frame=document.createElement('iframe');
    frame.id='episode-player';frame.title='Интерактивная история';
    frame.classList.add('ym-hide-content','ym-disable-clickmap');
    if(!preview && typeof goal==='function')job.detachGoals=attachEpisodeGoals(window,frame,goal,()=>job===player);
    frame.src=job.objectURL+'#'+role;
    frame.onload=()=>{
      // Не меняем запечатанную HTML: обновляем метаданные загруженного Blob-документа.
      if (frame.contentDocument) setHeightFavicon('player',true,frame.contentDocument);
      frame.focus();
    };
    dialog.querySelector('p').replaceWith(frame);
    if(!preview && source) {
      const link=()=>{if(frame.contentDocument?.body)frame.contentWindow.dispatchEvent(new frame.contentWindow.CustomEvent('site-book',{detail:source}))};
      frame.addEventListener('load',link);
    }
  }catch{
    if(job!==player)return;
    job.detachGoals?.();
    failed=true;
    dialog.querySelector('p').textContent='Не удалось открыть историю. Проверьте соединение и обновите страницу.';
  }
}
// Читалка не загружает снимки и плеер. В новом выпуске без отдельного текста
// можно прочесть те же два раздела из проверенного пакета, не запуская игру.
async function readingPart(data) {
  const {packet} = await import('./episode-sample.js' + url.search);
  if (packet.edition !== data.edition) {
    const {title} = await banner(data);
    return {title,frag:sampleText(await (await readerBlob(data)).text())};
  }
  const bytes = await decryptPart(data,'text',packet.payload,packet.hash);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}
export async function episodeText(data) {
  return (await readingPart(data)).frag;
}
export async function publicSample(c, house) {
  if (!c.houseOn || house?.visible !== true) return null;
  const data = await readKey();
  if (!data) return null;
  const {title,frag} = await readingPart(data);
  const {book,entry} = storyOf(c,{title});
  if (textAvailable(book)) return book;
  if ((await readKey())?.key !== data.key) return null;
  return {...entry, frag};
}

export async function mountEpisode(root,c,house,bookKey,goal,renderStories){
  const now=++epoch;
  if(!c.houseOn || house?.visible!==true){closeEpisode(false);return}
  const role=new URLSearchParams(location.search).get('episode');
  if(!roles.includes(role) && !root.querySelector('.hp-home-promo,.hp-content>.hp-books,.bk .bk-top'))return;
  try {
    const data=await readKey();
    if(now!==epoch)return;
    if(!data){closeEpisode(false);return}
    const art=await banner(data);
    if(now!==epoch)return;
    const story=storyOf(c,art);
    const play=(role,label)=>'<a class="btn btn-line" href="./?episode='+role+'" data-vn-pov="'+role+'">'+label+'</a>';
    if(root.querySelector('.hp-books'))renderStories(story);
    mountLayout(root,{...art,book:story.book,read:readLink(story.href),play,goal},bookKey);
    if(roles.includes(role) && !player && !failed) await playEpisode(data,role,false,story.href,goal);
  }catch{if(now===epoch)closeEpisode(false)}
}
export function clearEpisode(){
  epoch++;
  closeEpisode(false);
}

// В предпросмотр передается обложка. Текст запрашивается отдельно, ключ остается в админке.
export function previewEpisode(root,art,c,renderStories){
  if(typeof art.photo!=='string' || !art.photo.startsWith('data:image/webp;base64,'))return;
  const story=storyOf(c,art,true);
  if(root.querySelector('.hp-books'))renderStories(story);
  const play=(role,label)=>'<button type="button" class="btn btn-line" data-vn-pov="'+role+'">'+label+'</button>';
  mountLayout(root,{...art,book:story.book,read:readLink(story.href),play,preview:true,
    goal:(_,opt)=>parent.postMessage({kind:'vn-preview',role:opt.pov},location.origin)});
}
