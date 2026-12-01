import { activePromoLinks, promoChannel, promoReminderDate, isLitnetLink, linkCode, utmToken, promoToken, PROFILE, PROFILE_NAME } from '../../writer/js/promolinks.js';
import { campaignTags } from './attribution.js';

export const directLinks = (rows=[]) => activePromoLinks(rows).filter(x=>promoChannel(x)==='direct');
export const campaignLinks = (rows, cid) => directLinks(rows).filter(x=>String(x.directCampaignId||'')===String(cid));
export function tagCheck(row, camp, ads=[]){
  const tags=campaignTags(camp,ads), expected=linkCode(row);
  return {tags,expected,state:!expected||!tags.length?'unknown':tags.length===1&&tags[0]===expected?'match':'mismatch'};
}
// Read the actual UTM only when the snapshot has one unambiguous literal value.
// Never derive an expiration date or a referral URL from that value.
export function campaignPromoPrefill(rows, camp, ads=[], bookId=''){
  const tags=campaignTags(camp,ads.filter(x=>x.state!=='ARCHIVED'));
  const token=tags.length===1&&/^[A-Za-z0-9_-]{1,128}$/.test(tags[0])?tags[0]:'';
  const matches=token?directLinks(rows).filter(x=>linkCode(x)===token):[];
  const row=matches.length===1&&!matches[0].directCampaignId&&(!bookId||String(matches[0].bookId)===String(bookId)||matches[0].bookId===PROFILE)?matches[0]:null;
  return {tags,utm:token?'utm_litref='+token:'',row};
}
// Existing links are reused by their exact ref URL. Never take over a different campaign's record.
export function saveCampaignPromo(rows, camp, books, input, {id, now, newId}){
  const cid=String(camp.id), active=directLinks(rows);
  if(!/^\d+$/.test(cid)) throw Error('Нет действительного ID кампании');
  const bookId=String(input.bookId||''), book=books.find(b=>String(b.id)===bookId);
  if(!book&&bookId!==PROFILE) throw Error('Выберите книгу или профиль автора');
  const url=String(input.url||'').trim(), rawTag=String(input.utm||'').trim(), token=utmToken(rawTag), utm=token?'utm_litref='+token:'', expires=String(input.expires||'');
  if(!isLitnetLink(url)) throw Error('Нужна ссылка https://litnet.com/ref/...');
  if(rawTag&&!utm) throw Error('Проверьте метку utm_litref');
  if(!promoReminderDate(expires)) throw Error('Укажите дату окончания новых привязок');
  const destination=String(input.destination||'').trim();
  if(destination&&!isLitnetLink(destination,'destination')) throw Error('Ссылка назначения должна вести на Литнет');
  const allExact=activePromoLinks(rows).filter(x=>promoToken(x.url)===promoToken(url)&&promoToken(url));
  if(allExact.some(x=>promoChannel(x)!=='direct'))throw Error('Эта ссылка уже зарегистрирована для другого канала. Используйте отдельную ссылку.');
  const exact=allExact;
  if(exact.length>1) throw Error('В реестре несколько одинаковых ссылок. Сначала устраните дубли в Мастерской.');
  const bound=campaignLinks(rows,cid);
  if(bound.length>1) throw Error('У кампании несколько записей. Сначала проверьте реестр в Мастерской.');
  let previous=id?active.find(x=>x.id===id):bound[0]||exact[0];
  if(id&&!previous) throw Error('Запись уже изменилась или архивирована. Откройте карточку заново.');
  if(previous?.directCampaignId&&String(previous.directCampaignId)!==cid) throw Error('Ссылка уже привязана к другой кампании. Используйте отдельную ссылку или обновите общую запись в Мастерской.');
  if(previous&&String(previous.bookId)!==bookId) throw Error('Ссылка уже относится к другой книге. Проверьте книгу или профиль.');
  if(exact[0]&&previous&&exact[0].id!==previous.id) throw Error('Такая ссылка уже зарегистрирована. Не создаём дубли.');
  if(bound[0]&&previous&&bound[0].id!==previous.id) throw Error('Кампания уже имеет другую запись. Обновите существующую.');
  if(!id&&!bound.length&&previous&&(previous.expires!==expires||linkCode(previous)!==(token||promoToken(url)))) throw Error('Эта ссылка уже есть в реестре. Выберите «Привязать» у существующей записи, чтобы проверить дату и метку.');
  previous=previous||{};
  const changed=previous.url!==url||previous.expires!==expires||utmToken(previous.utm)!==token;
  const history=[...(previous.history||[])];
  if(previous.url&&changed) history.push({url:previous.url,utm:previous.utm||'',expires:previous.expires,savedAt:now});
  return {...previous,id:previous.id||newId,createdAt:previous.createdAt||now,modifiedAt:now,status:'active',channel:'direct',directCampaignId:cid,bookId,book:book?.title||PROFILE_NAME,campaign:String(camp.name||cid),url,utm,destination:destination||previous.destination||'',expires,history:history.slice(-20),...(changed?{reminderDoneFor:'',appliedTag:'',appliedAt:''}:{})};
}
