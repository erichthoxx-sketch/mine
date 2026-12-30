// Owner-only scheduling UI. Plain text is read just from the selected local file,
// encrypted before any transaction, and never saved in site/main or localStorage.
import { chapterFirst,chapterMax,chapterId,chapterTime,nextChapterDate,initialChapterDate,
  chapterQueue,chapterRelease,sealChapter,openChapter } from '../house-chapters.js';
import { esc } from '../content.js';

const iso = timestamp => timestamp?.toDate?.().toISOString();
export function openChapterQueue(db,F) {
  const own=n=>F.doc(db,chapterQueue,chapterId(n)), pub=n=>F.doc(db,chapterRelease,chapterId(n));
  return {
    async list(){
      const result=await F.getDocsFromServer(F.collection(db,chapterQueue));
      const rows=result.docs.map(x=>({ordinal:x.data().ordinal,publishAt:iso(x.data().publishAt)}))
        .sort((a,b)=>a.ordinal-b.ordinal);
      if(rows.some((r,i)=>r.ordinal!==chapterFirst+i||!r.publishAt||
        (i&&chapterTime(nextChapterDate(rows[i-1].publishAt))!==r.publishAt)))throw Error('chapter-sequence');
      return rows;
    },
    async schedule(packet){
      // Decrypt only in local memory to check this precise approved file before writing.
      await openChapter(packet,packet.ordinal);
      const n=packet.ordinal;
      await F.runTransaction(db,async t=>{
        const [a,b,prior]=await Promise.all([t.get(own(n)),t.get(pub(n)),n>chapterFirst?t.get(own(n-1)):null]);
        if(a.exists()||b.exists()||(n>chapterFirst&&(!prior?.exists()||
          chapterTime(nextChapterDate(iso(prior.data().publishAt)))!==packet.publishAt)))throw Error('chapter-conflict');
        const sealed={book:packet.book,ordinal:n,publishAt:F.Timestamp.fromDate(new Date(packet.publishAt)),approved:true,
          key:packet.key,iv:packet.iv,ciphertext:packet.ciphertext,digest:packet.digest};
        t.set(own(n),sealed); t.set(pub(n),sealed);
      });
    },
    async cancel(n){
      await F.runTransaction(db,async t=>{
        const [a,b,next]=await Promise.all([t.get(own(n)),t.get(pub(n)),n<chapterMax?t.get(own(n+1)):null]);
        if(!a.exists()||!b.exists()||next?.exists())throw Error('chapter-conflict');
        // The rules, not this client's clock, prohibit cancellation after release.
        t.delete(own(n)); t.delete(pub(n));
      });
    }
  };
}

export function chapterControls(h,enabled){
  if(!enabled)return '';
  const state=h.chapterState, usable=h.ready&&!h.busy&&!h.loading&&state&&!state.error;
  const rows=state?.rows||[], last=rows.at(-1), next=last?last.ordinal+1:chapterFirst;
  const date=last?nextChapterDate(last.publishAt):initialChapterDate;
  const disabled=usable?'':' disabled';
  const format=at=>new Date(Date.parse(at)+3*3600000).toISOString().slice(0,10).split('-').reverse().join('.')+' · 17:00 МСК';
  return '<fieldset id="vysotka-chapters"><legend>Таймер глав · Роман с проживанием</legend>'+
    '<p class="note">Пролог и первая глава остаются как есть. Следующие главы доступны только после указанной даты по времени сервера. Текст шифруется в браузере до записи.</p>'+
    (!state||state.error?'<p class="note">Очередь не удалось проверить. До установки и проверки правил таймер отключен.</p>':'')+
    (rows.length?'<ol class="house-rail">'+rows.map(r=>'<li>Глава '+r.ordinal+' · '+esc(format(r.publishAt))+
      (r===last?'<button class="quiet" type="button" data-act="chapterCancel" data-id="'+r.ordinal+'"'+disabled+'>Отменить будущий слот</button>':'')+'</li>').join('')+'</ol>':
      '<p class="note">Следующие главы еще не поставлены на таймер.</p>')+
    (next<=chapterMax?'<label class="f"><span>Глава '+next+' · дата выпуска (17:00 МСК)</span><input id="chapter-date" type="date" value="'+esc(date)+'"'+disabled+'></label>'+
      '<label class="f"><span>Утвержденный текст главы '+next+' (UTF-8 .txt)</span><input id="chapter-file" type="file" accept=".txt,text/plain"'+disabled+'></label>'+
      '<button class="btn line" type="button" data-act="chapterSchedule" data-id="'+next+'"'+disabled+'>Утвердить и поставить на таймер</button>':'')+
    '<p class="note" role="status">'+esc(h.chapterFeedback||'')+'</p></fieldset>';
}

async function updateQueue(S,render,work){
  const h=S.house, api=S.store.chapters;
  if(!api||!h.ready||h.busy||h.loading||h.chapterState?.error||!h.chapterState)return false;
  h.busy=true;h.chapterFeedback='Проверяем…';render();
  try{
    await work(api,h);
    if(S.house!==h)return false;
    h.chapterState={rows:await api.list()};h.chapterFeedback='Очередь обновлена.';
  }catch(e){if(S.house===h){h.chapterFeedback='Не удалось подтвердить изменение. Проверьте дату, номер, текст и доступ к правилам. Обновите очередь.';try{h.chapterState={rows:await api.list()}}catch{h.chapterState={error:true}}}}
  finally{h.busy=false;if(S.house===h&&S.tab==='house')render()}
  return false;
}
export function scheduleChapter(S,render,n){
  const h=S.house, file=document.getElementById('chapter-file')?.files?.[0],date=document.getElementById('chapter-date')?.value;
  if(!file||file.size>200000||!date){h.chapterFeedback='Выберите дату и файл утвержденной главы до 200 КБ.';render();return false}
  if(!confirm('Глава '+n+' выйдет '+date+' в 17:00 МСК. Подтверждаете, что это окончательный утвержденный текст?'))return false;
  return updateQueue(S,render,async(api,h)=>{
    const packet=await sealChapter(n,date,await file.text());
    if(S.house!==h||S.tab!=='house')throw Error('chapter-conflict');
    await api.schedule(packet);
  });
}
export function cancelChapter(S,render,n){
  if(!confirm('Отменить будущий выпуск главы '+n+'? Уже вышедшие главы отменить нельзя.'))return false;
  return updateQueue(S,render,api=>api.cancel(n));
}
