// Visual note editor. The wire format is an allowlisted tree, not author HTML.
import { renderNoteBody, noteHttps, NOTE_RICH_PREFIX } from '../../js/house-note-content.js';
const tags={P:'p',DIV:'p',H1:'h2',H2:'h2',H3:'h3',H4:'h3',H5:'h3',H6:'h3',BLOCKQUOTE:'blockquote',UL:'ul',OL:'ol',LI:'li',B:'strong',STRONG:'strong',I:'em',EM:'em',BR:'br'};
export function noteEditorValue(root){
  function children(node,depth){return [...node.childNodes].flatMap(n=>nodes(n,depth));}
  function nodes(n,depth){
    if(depth>28)return [n.textContent||''];
    if(n.nodeType===3)return [n.data];
    if(n.nodeType!==1)return [];
    if(n.tagName==='FIGURE' && n.dataset.noteMedia){
      return [[n.dataset.noteMedia,n.dataset.src,n.dataset.label||'']];
    }
    if(n.tagName==='A'){
      const url=noteHttps(n.getAttribute('href'));
      return url?[['a',url.href,children(n,depth+1)]]:children(n,depth+1);
    }
    const tag=tags[n.tagName], kids=n.tagName==='BR'?[]:children(n,depth+1);
    if(!tag)return kids;
    if(!kids.length&&tag!=='br')return [];
    return [[tag,kids]];
  }
  return !root.textContent.trim()&&!root.querySelector('figure[data-note-media]')?'':NOTE_RICH_PREFIX+JSON.stringify(children(root,0));
}
export function noteEditorHTML(text){
  // Keep legacy notes unchanged until the actual body is edited.
  return renderNoteBody(text,{editor:true});
}
export function notePlainLength(el){return (el?.textContent||'').trim().length;}

// Standalone archive copy: uploaded photos are embedded, video remains a clickable link.
// Neither the archive copy nor the editor executes an embedded video.
export function noteArchiveHTML(note){
  const temp=document.createElement('template');
  temp.innerHTML=renderNoteBody(note.text,{editor:true});
  for(const fig of temp.content.querySelectorAll('figure[data-note-media]')){
    if(fig.dataset.noteMedia==='video'){
      const a=document.createElement('a');
      a.href=fig.dataset.src;a.textContent=fig.dataset.label||'Видео';
      a.rel='noreferrer noopener';fig.replaceChildren(a);
    }
    for(const key of ['contenteditable','data-note-media','data-src','data-label'])fig.removeAttribute(key);
  }
  const h=document.createElement('h1');h.textContent=note.title||'Без названия';
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Записка</title><style>body{max-width:680px;margin:40px auto;padding:0 20px;font:18px/1.7 Georgia,serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}figure{margin:1em 0}</style><body>'+h.outerHTML+temp.innerHTML+'</body></html>';
}
