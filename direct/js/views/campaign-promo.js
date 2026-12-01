import { esc, acts, openSheet, opt, toast, uid } from '../../../js/ui.js';
import { fmtDate } from '../../../js/format.js';
import { promoRenewalDate, linkCode, PROFILE, PROFILE_NAME } from '../../../writer/js/promolinks.js';
import { campaignLinks, directLinks, tagCheck, saveCampaignPromo, campaignPromoPrefill } from '../campaign-promo.js';
import { demo } from '../demo.js';
const app=()=>window.__app;
const eligible=(a)=>!demo.on&&!a.ctx().settings.direct?.sandbox;
const registryReady=a=>a.store.mode!=='firebase'||!!a.store.loaded?.w_promolinks&&!!a.store.loaded?.w_books;
const params=row=>'utm_litref='+linkCode(row);
const button=(cid,id='',book='',label='Изменить')=>'<button data-act="direct.utm" data-cid="'+esc(String(cid))+'" data-id="'+esc(id)+'" data-book="'+esc(book)+'">'+esc(label)+'</button>';
export function campaignPromoHtml(a,camp,book){
  if(!eligible(a))return '';
  const c=a.ctx(), all=c.data.w_promolinks||[], rows=campaignLinks(all,camp.id);
  if(!registryReady(a))return '<div class="card"><h2>UTM и Планер</h2><p class="small muted">Загружается общий реестр ссылок.</p></div>';
  const main=a.snap('main')||{}, ads=main.ads||[];
  const prefill=campaignPromoPrefill(all,camp,ads,book?.id||'');
  const candidates=directLinks(all).filter(x=>!x.directCampaignId&&((book?.id&&String(x.bookId)===String(book.id))||x.bookId===PROFILE));
  return '<div class="card"><div class="row between"><h2 style="margin:0">UTM и Планер</h2>'+(!rows.length?button(camp.id,prefill.row?.id||'',String(book?.id||''),prefill.row?'Привязать найденную':'+ Ссылка'):'')+'</div>'+
  (rows.length?rows.map(row=>{
    const v=tagCheck(row,camp,ads), due=promoRenewalDate(row);
    const text=v.state==='match'?'В последнем снимке найдена совпадающая метка.':v.state==='mismatch'?'Метки в последнем снимке отличаются или их несколько: '+v.tags.join(', ')+'. Проверьте параметры URL в кабинете.':'Метка в последнем снимке не подтверждена. Проверьте параметры URL в кабинете.';
    return '<div class="item"><div class="row between"><b>'+esc(params(row))+'</b>'+button(camp.id,row.id,'',row.expires?'Изменить':'Указать срок')+'</div><div class="small muted">Новые привязки до '+esc(row.expires?fmtDate(row.expires):'—')+' · напоминание '+esc(due?fmtDate(due):'—')+'</div><p class="small '+(v.state==='mismatch'?'warnc':'muted')+'">'+esc(text)+'</p><button class="link" data-act="direct.utmCopy" data-value="'+esc(params(row))+'">Скопировать метку</button></div>';
  }).join(''):(prefill.utm?'<p class="small">Метка из Яндекса: <b>'+esc(prefill.utm)+'</b></p>':prefill.tags.length?'<p class="small warnc">Найдено несколько или неподдерживаемые метки. Выберите нужную вручную.</p>':'<p class="small muted">Метка пока не найдена в снимке Яндекса.</p>')+'<p class="small muted">'+(prefill.row?'Ссылка и срок уже есть в общем реестре. Подтвердите привязку.':'Укажите срок из «Мой Литнет»; ссылка необязательна, если метка известна.')+' Напоминание появится в Планере.</p>')+
  (!rows.length&&candidates.length?'<div class="list"><p class="small muted">Или привяжите уже сохранённую ссылку:</p>'+candidates.map(x=>'<div class="item"><div class="row between"><span>'+esc(x.campaign||x.book||'Ссылка')+'</span>'+button(camp.id,x.id,'','Привязать')+'</div><span class="small muted">'+esc(params(x))+'</span></div>').join('')+'</div>':'')+
  '<p class="small muted">Один общий реестр с Мастерской. Сохранение здесь не меняет параметры Яндекс.Директа.</p></div>';
}
acts['direct.utmCopy']=async d=>{try{await navigator.clipboard.writeText(d.value);toast('Скопировано для параметров URL');}catch{prompt('Скопируйте метку:',d.value);}return false;};
acts['direct.utm']=d=>{
  const a=app(), c=a.ctx();
  if(!eligible(a)||!registryReady(a))return false;
  const camp=(a.snap('main')?.campaigns||[]).find(x=>String(x.id)===d.cid);
  if(!camp)return false;
  const all=c.data.w_promolinks||[], bound=campaignLinks(all,camp.id), prefill=campaignPromoPrefill(all,camp,a.snap('main')?.ads||[],d.book||'');
  const row=d.id?directLinks(all).find(x=>x.id===d.id):bound[0]||prefill.row;
  if(d.id&&!row)return false;
  const books=c.data.w_books||[], bookId=row?.bookId||d.book||'';
  const tags=prefill.tags, initialUtm=row?(row.utm||('utm_litref='+linkCode(row))):prefill.utm;
  openSheet('UTM и напоминание', '<p class="small muted">'+esc(camp.name)+' · ID '+esc(String(camp.id))+'</p>'+
    '<label>Книга</label><select name="bookId" required><option value="">Выберите книгу</option>'+opt(PROFILE,PROFILE_NAME,bookId)+books.map(b=>opt(b.id,b.title,bookId)).join('')+'</select>'+
    '<label>Ссылка из Литнета (необязательно, если метка известна)</label><input name="url" type="url" value="'+esc(row?.url||'')+'" placeholder="https://litnet.com/ref/...">'+
    '<label>UTM-метка (подставляется из Яндекса, если однозначна)</label><input name="utm" value="'+esc(initialUtm)+'" placeholder="utm_litref=...">'+
    (tags.length?'<p class="small muted">В последнем снимке: '+esc(tags.join(', '))+(row&&prefill.utm&&prefill.utm!==initialUtm?' · сохранённая метка отличается, проверьте перед заменой.':'')+'</p>':'')+
    '<label>Куда ведёт (необязательно)</label><input name="destination" type="url" value="'+esc(row?.destination||'')+'" placeholder="https://litnet.com/ru/book/...">'+
    '<label>Новые привязки до</label><input name="expires" type="date" required value="'+esc(row?.expires||'')+'">'+
    '<p class="hint">Дата из «Мой Литнет». Планер поставит задачу за 2 календарных дня до окончания. Параметры URL меняются в кабинете Яндекса вручную.</p>',
    async fd=>{try{
      if(!eligible(a)||!registryReady(a))throw Error('Общий реестр сейчас недоступен');
      const current=a.ctx(), latest=(a.snap('main')?.campaigns||[]).find(x=>String(x.id)===d.cid);
      if(!latest)throw Error('Кампания недоступна');
      const v=saveCampaignPromo(current.data.w_promolinks||[],latest,current.data.w_books||[],Object.fromEntries(fd),{id:row?.id,now:new Date().toISOString(),newId:'utm_'+uid()});
      await a.store.put('w_promolinks',v); a.rerender();toast('Ссылка сохранена. Напоминание в Планере.');
    }catch(e){toast(e.message);return false;}},{submitText:'Сохранить ссылку'});
  return false;
};
