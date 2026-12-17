// A small, deliberately strict note format. Never accept author HTML or arbitrary embed code.
const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const NOTE_LIMIT=60000;
export const NOTE_RICH_PREFIX='HN2\n';
export function noteHttps(value) {
  try {
    const u=new URL(String(value).trim());
    if(u.protocol!=='https:'||u.username||u.password||!u.hostname) return null;
    return u;
  } catch {return null;}
}
export function noteVideoUrl(value) {
  const u=noteHttps(value);
  if(!u) return null;
  const host=u.hostname.toLowerCase(), p=u.pathname.split('/').filter(Boolean);
  if(['youtu.be','youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(host)){
    const id=host==='youtu.be'?p[0]:p[0]==='watch'?u.searchParams.get('v'):['embed','shorts','live'].includes(p[0])?p[1]:null;
    if(/^[\w-]{11}$/.test(id||'')) return 'https://www.youtube-nocookie.com/embed/'+id;
  }
  if(['rutube.ru','www.rutube.ru'].includes(host)){
    const id=p[0]==='play'&&p[1]==='embed'?p[2]:p[0]==='video'?p[1]:null;
    if(/^[0-9a-f]{32}$/i.test(id||'')) return 'https://rutube.ru/play/embed/'+id;
  }
  if(['vk.com','www.vk.com','vkvideo.ru','www.vkvideo.ru'].includes(host)){
    let m=/^\/video(-?\d{1,15})_(\d{1,15})\/?$/.exec(u.pathname);
    if(!m&&u.pathname==='/video_ext.php') {
      const owner=u.searchParams.get('oid'), id=u.searchParams.get('id');
      if(/^-?\d{1,15}$/.test(owner||'')&&/^\d{1,15}$/.test(id||''))m=['',owner,id];
    }
    if(m) {
      const h=u.searchParams.get('hash');
      return 'https://vkvideo.ru/video_ext.php?oid='+m[1]+'&id='+m[2]+(/^[a-zA-Z0-9_-]{1,128}$/.test(h||'')?'&hash='+h:'');
    }
  }
  return null;
}
const imageSrc = s => /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/i.test(s) && s.length<=NOTE_LIMIT
  ? s : noteHttps(s)?.href || null;
const safeLink=(label,url)=>'<a class="hn-content-link" href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
function inline(text) {
  const token=/(\[([^\]\n]{1,250})\]\((https:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_)/g;
  let out='', end=0;
  for(const m of text.matchAll(token)){
    out+=escapeHTML(text.slice(end,m.index));
    out+=m[2] ? (noteHttps(m[3])?safeLink(escapeHTML(m[2]),noteHttps(m[3]).href):escapeHTML(m[0]))
      : m[4] ? '<strong>'+escapeHTML(m[4])+'</strong>' : '<em>'+escapeHTML(m[5]||m[6])+'</em>';
    end=m.index+m[0].length;
  }
  return out+escapeHTML(text.slice(end));
}
function media(line,editor) {
  const m=/^([!@])\[([^\]\n]{0,250})\]\(([^\s)]+)\)$/.exec(line);
  if(!m) return '';
  const [,type,label,url]=m;
  return renderMedia(type==='!'?'img':'video',url,label,editor);
}
function renderMedia(type,url,label,editor) {
  const title=escapeHTML(label||'Видео');
  const attrs=(src)=>editor?' contenteditable="false" data-note-media="'+type+'" data-src="'+escapeHTML(src)+'" data-label="'+escapeHTML(label)+'"':'';
  if(type==='img'){
    const src=imageSrc(url);
    if(!src) return '';
    return '<figure class="hn-media"'+attrs(src)+'><img class="hn-photo" src="'+escapeHTML(src)+'" alt="'+escapeHTML(label)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
      +(label?'<figcaption>'+escapeHTML(label)+'</figcaption>':'')+'</figure>';
  }
  const link=noteHttps(url);
  if(!link) return '';
  if(editor)return '<figure class="hn-media hn-video-placeholder"'+attrs(link.href)+'>▶ '+title+' · '+escapeHTML(link.hostname)+'</figure>';
  const safe=noteVideoUrl(url);
  if(!safe) {
    if(/\.(mp4|webm)$/i.test(link.pathname)) {
      return '<figure class="hn-media"><video class="hn-video-file" controls playsinline preload="none" src="'+escapeHTML(link.href)+'" aria-label="'+title+'"></video><figcaption>'+safeLink(title,link.href)+'</figcaption></figure>';
    }
    return '<p>'+safeLink(title+' ↗',link.href)+'</p>';
  }
  return '<figure class="hn-media"><iframe class="hn-video-frame" src="'+escapeHTML(safe)+'" title="'+title
    +'" referrerpolicy="strict-origin-when-cross-origin" loading="lazy" sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe><figcaption>'
    +safeLink('Открыть видео ↗',link.href)+'</figcaption></figure>';
}
const richTags=new Set(['p','h2','h3','blockquote','ul','ol','li','strong','em','br']);
function renderTree(items,editor,depth=0){
  if(!Array.isArray(items)||depth>30)return '';
  return items.map(n=>{
    if(typeof n==='string')return escapeHTML(n);
    if(!Array.isArray(n))return '';
    const [tag,value,more]=n;
    if(tag==='img'||tag==='video')return typeof value==='string'&&typeof more==='string'?renderMedia(tag,value,more.slice(0,250),editor):'';
    if(tag==='a'){
      const url=typeof value==='string'?noteHttps(value):null;
      const label=renderTree(more,editor,depth+1);
      return url?safeLink(label,url.href):label;
    }
    if(tag==='br')return '<br>';
    return richTags.has(tag)?'<'+tag+'>'+renderTree(value,editor,depth+1)+'</'+tag+'>':'';
  }).join('');
}
export function renderNoteBody(text,{editor=false}={}) {
  if(typeof text==='string'&&text.startsWith(NOTE_RICH_PREFIX)){
    if(text.length>NOTE_LIMIT)return '';
    try{return renderTree(JSON.parse(text.slice(NOTE_RICH_PREFIX.length)),editor);}catch{return '';}
  }
  const rows=String(text ?? '').slice(0,NOTE_LIMIT).replace(/\r\n?/g,'\n').split('\n');
  const chunks=[];
  let group=[], groupType='';
  const flush=()=>{
    if(!group.length)return;
    const body=group.map(inline);
    chunks.push(groupType==='ul'||groupType==='ol'
      ? '<'+groupType+'>'+body.map(x=>'<li>'+x+'</li>').join('')+'</'+groupType+'>'
      : groupType==='quote'?'<blockquote>'+body.join('<br>')+'</blockquote>':'<p>'+body.join('<br>')+'</p>');
    group=[];groupType='';
  };
  const lineAs=(type,value)=>{if(groupType!==type)flush();groupType=type;group.push(value);};
  for(const raw of rows) {
    const x=raw.trim();
    if(!x){flush();continue;}
    const rich=media(x,editor);
    if(rich){flush();chunks.push(rich);continue;}
    const head=/^(#{1,3})\s+(.+)$/.exec(x);
    if(head){flush();const tag=head[1].length===1?'h2':'h3';chunks.push('<'+tag+'>'+inline(head[2])+'</'+tag+'>');continue;}
    const bullet=/^[-•]\s+(.+)$/.exec(x), ordered=/^\d+\.\s+(.+)$/.exec(x), quote=/^>\s*(.+)$/.exec(x);
    if(bullet)lineAs('ul',bullet[1]);
    else if(ordered)lineAs('ol',ordered[1]);
    else if(quote)lineAs('quote',quote[1]);
    else lineAs('p',raw);
  }
  flush();return chunks.join('');
}
export async function compressNoteImage(file,budget=NOTE_LIMIT) {
  if(!file || !/^image\/(?:jpeg|png|webp|gif|avif)$/i.test(file.type) || file.size>12000000) throw Error('Выбери JPG, PNG, GIF, AVIF или WebP до 12 МБ.');
  const room=Math.min(49000,Math.floor(budget)-300);
  if(room<1800)throw Error('В записке не хватает места для ещё одной картинки.');
  const source=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=source;
    await img.decode().catch(()=>{throw Error('Не удалось открыть картинку. Попробуй JPG или PNG.');});
    const canvas=document.createElement('canvas'), context=canvas.getContext('2d',{alpha:false});
    if(!context||!img.naturalWidth||!img.naturalHeight)throw Error('Не удалось обработать картинку.');
    for(const max of [1200,1000,800,640,520,420,340,260,180]){
      const f=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*f));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*f));
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [.79,.66,.54,.42]){
        let data=canvas.toDataURL('image/webp',q);
        if(!data.startsWith('data:image/webp;'))data=canvas.toDataURL('image/jpeg',q);
        if(data.length<=room&&imageSrc(data))return data;
      }
    }
    throw Error('Фото не помещается. Можно вставить ссылку или уменьшить изображение.');
  }finally{URL.revokeObjectURL(source);}
}
