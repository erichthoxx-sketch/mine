// Independent, sealed, server-gated chapters for the first Vysotka novel.
// No plaintext or future key is stored in site/main, GitHub, or a client cache.
import { firebaseConfig } from '../js/firebase-config.js';

export const chapterBook = 'vysotka-01';
export const chapterFirst = 2, chapterMax = 100;
export const chapterQueue = 'site_house_roman_queue', chapterRelease = 'site_house_roman_release';
export const initialChapterDate = '2026-12-31';
const maxBytes = 200000;
const normalized = s => String(s || '').replaceAll('*','').trim().replace(/\s+/g,' ').toLowerCase();
export const scheduledNovel = b => !!b && normalized(b.series)==='высотка' && normalized(b.title)==='роман с проживанием';
const validNumber = n => Number.isInteger(n) && n>=chapterFirst && n<=chapterMax;
export function chapterId(n){
  if(!validNumber(n))throw Error('chapter-number');
  return chapterBook+'-c'+String(n).padStart(4,'0');
}
export function chapterTime(date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('chapter-date');
  const when=Date.parse(date+'T17:00:00+03:00');
  if(!Number.isFinite(when)||new Date(when+3*3600000).toISOString().slice(0,10)!==date)throw Error('chapter-date');
  return new Date(when).toISOString();
}
export function nextChapterDate(iso){
  const date=new Date(Date.parse(iso)+86400000+3*3600000);
  return date.toISOString().slice(0,10);
}
const utf8 = new TextEncoder(), fromUtf8 = new TextDecoder('utf-8',{fatal:true});
const b64 = bytes => {
  let binary='';
  for(let i=0;i<bytes.length;i+=0x4000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x4000));
  return btoa(binary);
};
const unb64 = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
const aad = (n,at) => utf8.encode('vysotka-chapter-v1/'+chapterBook+'/'+n+'/'+at);
const headerNumber = line => {
  const match=String(line).trim().match(/^глава\s+(\d+)(?:[.:\s—–-].{0,80})?$/i);
  return match ? Number(match[1]) : null;
};
function chapterText(text,n){
  if(typeof text!=='string'||!text.trim()||utf8.encode(text).length>maxBytes)throw Error('chapter-text');
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const numbers=lines.map(headerNumber).filter(v=>v!==null);
  if(headerNumber(lines[0])!==n||numbers.length!==1||lines.length<2)throw Error('chapter-heading');
  return text;
}
function validPacket(packet,n){
  if(!packet||packet.book!==chapterBook||packet.ordinal!==n||!validNumber(n)||packet.approved!==true||
    typeof packet.publishAt!=='string'||!Number.isFinite(Date.parse(packet.publishAt))||
    new Date(Date.parse(packet.publishAt)).toISOString()!==packet.publishAt||
    !/^[A-Za-z0-9+/]{43}=$/.test(packet.key||'')||!/^[A-Za-z0-9+/]{16}$/.test(packet.iv||'')||
    typeof packet.ciphertext!=='string'||packet.ciphertext.length>300000||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(packet.ciphertext)||!/^[0-9a-f]{64}$/.test(packet.digest||''))throw Error('chapter-packet');
  if(chapterTime(packet.publishAt.slice(0,10))!==packet.publishAt)throw Error('chapter-date');
  return packet;
}
export async function sealChapter(n,date,text){
  if(!validNumber(n))throw Error('chapter-number');
  const publishAt=chapterTime(date);
  const bytes=utf8.encode(chapterText(text,n));
  const raw=crypto.getRandomValues(new Uint8Array(32)), iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(n,publishAt)},key,bytes);
  return validPacket({book:chapterBook,ordinal:n,publishAt,approved:true,
    key:b64(raw),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext)),digest:await hash(bytes)},n);
}
export async function openChapter(packet,n){
  const p=validPacket(packet,n);
  const key=await crypto.subtle.importKey('raw',unb64(p.key),'AES-GCM',false,['decrypt']);
  const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(p.iv),additionalData:aad(n,p.publishAt)},key,unb64(p.ciphertext)));
  if(await hash(bytes)!==p.digest)throw Error('chapter-integrity');
  return chapterText(fromUtf8.decode(bytes),n);
}
export function lastPublishedChapter(frag){
  const numbers=String(frag||'').split(/\r?\n/).map(headerNumber).filter(n=>n!==null);
  return numbers.length&&numbers.every((n,i)=>n===i+1)?numbers.length:null;
}
const base = 'https://firestore.googleapis.com/v1/projects/'+firebaseConfig.projectId+'/databases/(default)/documents/';
const packetOf = f => ({book:f?.book?.stringValue,ordinal:Number(f?.ordinal?.integerValue),publishAt:f?.publishAt?.timestampValue ?
  new Date(f.publishAt.timestampValue).toISOString() : '',approved:f?.approved?.booleanValue,
  key:f?.key?.stringValue,iv:f?.iv?.stringValue,ciphertext:f?.ciphertext?.stringValue,digest:f?.digest?.stringValue});

// Direct GETs only, in order. A denied/missing/unavailable slot ends the contiguous release.
// Security Rules—not the browser time, URL, or local storage—decide if a key can be read.
export async function loadDueChapters(book,house,fetcher=fetch){
  if(!scheduledNovel(book)||house?.visible!==true)return book;
  const start=lastPublishedChapter(book.frag);
  if(start===null||start>=chapterMax)return book;
  let frag=book.frag;
  for(let n=Math.max(chapterFirst,start+1);n<=chapterMax;n++){
    try{
      const r=await fetcher(base+chapterRelease+'/'+chapterId(n)+'?key='+encodeURIComponent(firebaseConfig.apiKey),
        {cache:'no-store',credentials:'omit',signal:typeof AbortSignal?.timeout==='function'?AbortSignal.timeout(3500):undefined});
      if(!r.ok)break;
      const packet=packetOf((await r.json()).fields);
      const text=await openChapter(packet,n);
      frag+= '\n\n'+text;
    }catch{break}
  }
  return frag===book.frag?book:{...book,frag};
}
