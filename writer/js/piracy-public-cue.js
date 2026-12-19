import { publicEvidenceUrl, exactEvidenceKey } from './piracy-evidence.js';
const cleanText=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ');
function publicCue(input){
 const cue=cleanText(input);
 return cue.length>=12&&cue.length<=100&&cue.split(' ').filter(x=>/[\p{L}\p{N}]/u.test(x)).length>=3
   && /^[\p{L}\p{M}\p{N}\p{Zs}.,…!?'’«»–—-]+$/u.test(cue) ? cue : '';
}
function makeCueConfig({bookId,publicPage,cue,consent},at=new Date().toISOString()){
 const phrase=publicCue(cue), official=publicEvidenceUrl(publicPage);
 if(!consent||!String(bookId||'').trim()||!phrase||!official.startsWith('https://'))return null;
 return {enabled:true,bookId:String(bookId),publicPage:official,cue:phrase,revision:at};
}
function activeCue(cfg){
 if(cfg?.enabled!==true||!cfg.revision||!Number.isFinite(Date.parse(cfg.revision)))return null;
 return makeCueConfig({...cfg,consent:true},cfg.revision);
}
function cueQuery(url,cfg){
 const target=publicEvidenceUrl(url),pilot=activeCue(cfg);
 if (!target||!pilot)return '';
 const host=new URL(target).hostname;
 return `site:${host} "${pilot.cue}"`;
}
function cueMatch(result,url,cfg){
 const verified=activeCue(cfg);
 const expected=exactEvidenceKey(url);
 if(!verified||!expected||exactEvidenceKey(result?.url)!==expected)return false;
 const title=cleanText(result?.title).toLocaleLowerCase('ru');
 const cue=verified.cue.toLocaleLowerCase('ru');
 for(let i=title.indexOf(cue);i>=0;i=title.indexOf(cue,i+1)){
   const boundary=x=>!x||!/[\p{L}\p{M}\p{N}]/u.test(x);
   if(boundary(title[i-1])&&boundary(title[i+cue.length]))return true;
 }
 return false;
}
export { publicCue, makeCueConfig, activeCue, cueQuery, cueMatch };

