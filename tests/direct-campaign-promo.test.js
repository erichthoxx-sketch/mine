import test from 'node:test';
import assert from 'node:assert/strict';
import {saveCampaignPromo, campaignLinks, tagCheck, campaignPromoPrefill, campaignPromoImports} from '../direct/js/campaign-promo.js';
import {promoLinkTasks,linkCode,promoDoneKey} from '../writer/js/promolinks.js';
const camp={id:71,name:'Вдова — покупки',track:'utm_litref=real123'}, books=[{id:'b',title:'Вдова'}], input={bookId:'b',url:'https://litnet.com/ref/ref123',utm:'utm_litref=real123',expires:'2026-12-08'}, options={now:'2026-12-01T12:00:00Z',newId:'new'};
test('registering a campaign shares one record and the planner has a deep link and correct date',()=>{
 const row=saveCampaignPromo([],camp,books,input,options);
 assert.equal(row.directCampaignId,'71');assert.equal(linkCode(row),'real123');
 const tasks=promoLinkTasks([row],'2026-12-01');
 assert.equal(tasks.length,1);assert.equal(tasks[0].date,'2026-12-06');assert.equal(tasks[0].href,'../direct/#/c/71');assert.equal(tasks[0].to,'');
});
test('existing exact ref is reused rather than duplicated',()=>{
 const old={id:'old',bookId:'b',url:input.url,utm:input.utm,expires:input.expires,channel:'direct'};
 const row=saveCampaignPromo([old],camp,books,input,options);
 assert.equal(row.id,'old');assert.equal(campaignLinks([row],71).length,1);
});
test('renewal keeps ID and history and reactivates reminder',()=>{
 const old={...saveCampaignPromo([],camp,books,input,options),reminderDoneFor:input.expires};
 const row=saveCampaignPromo([old],camp,books,{...input,url:'https://litnet.com/ref/new123',expires:'2027-01-08'},{...options,id:old.id});
 assert.equal(row.id,old.id);assert.equal(row.history[0].url,input.url);assert.equal(row.reminderDoneFor,'');
});
test('an existing link bound to another campaign or book cannot be silently reassigned',()=>{
 const old=saveCampaignPromo([],camp,books,input,options);
 assert.throws(()=>saveCampaignPromo([old],{id:72},books,input,options),/другой кампании/);
 assert.throws(()=>saveCampaignPromo([old],camp,books,{...input,bookId:'profile'},options),/другой книге/);
});
test('actual snapshot match, conflicting tags, and missing API data stay separate',()=>{
 const row=saveCampaignPromo([],camp,books,input,options);
 assert.equal(tagCheck(row,camp).state,'match');
 assert.equal(tagCheck(row,camp,[{cid:71,href:'https://litnet.com/ru/book/x-b1?utm_litref=other'}]).state,'mismatch');
 assert.equal(tagCheck(row,{id:71}).state,'unknown');
});
test('invalid expiration and referral links are rejected',()=>{
 assert.throws(()=>saveCampaignPromo([],camp,books,{...input,expires:'2026-02-31'},options),/дату/);
 assert.throws(()=>saveCampaignPromo([],camp,books,{...input,url:'https://example.com/ref/ref123'},options),/ссылка/);
});

test('short explicit tags are preserved, and a renewed link has a new completion key',()=>{
 const old=saveCampaignPromo([],camp,books,{...input,utm:'utm_litref=abc'},options);
 assert.equal(linkCode(old),'abc');
 const renewed=saveCampaignPromo([old],camp,books,{...input,expires:'2027-01-08'},{...options,id:old.id});
 assert.notEqual(promoDoneKey(old),promoDoneKey(renewed));
 assert.equal(promoLinkTasks([renewed], '2026-12-01')[0].doneKey,promoDoneKey(renewed));
});
test('an existing reference with a different tag is not silently overwritten from the new-link form',()=>{
 const old={id:'old',bookId:'b',url:input.url,utm:'utm_litref=other',expires:input.expires,channel:'direct'};
 assert.throws(()=>saveCampaignPromo([old],camp,books,input,options),/Привязать/);
 assert.throws(()=>saveCampaignPromo([{...old,channel:'social'}],camp,books,input,options),/другого канала/);
});

test('unique actual UTM prefills the form, without inventing a URL or expiration',()=>{
 const p=campaignPromoPrefill([],camp);
 assert.equal(p.utm,'utm_litref=real123');assert.equal(p.row,null);
 const fromAd=campaignPromoPrefill([],{id:71},[{cid:71,href:'https://litnet.com/ru/book/x-b1?utm_litref=abc'}]);
 assert.equal(fromAd.utm,'utm_litref=abc');
});
test('existing unique exact tag supplies the referral and expiration, with no duplicate',()=>{
 const old={id:'old',bookId:'b',url:input.url,utm:input.utm,expires:input.expires,channel:'direct'};
 const p=campaignPromoPrefill([old],camp,[],'b');
 assert.equal(p.row.id,'old');assert.equal(p.row.expires,input.expires);
 assert.equal(campaignPromoPrefill([{...old,directCampaignId:'72'}],camp,[],'b').row,null);
 assert.equal(campaignPromoPrefill([old],camp,[],'other').row,null);
 assert.equal(campaignPromoPrefill([old,{...old,id:'duplicate'}],camp,[],'b').row,null);
});
test('conflicting or dynamic tags are not filled automatically',()=>{
 assert.equal(campaignPromoPrefill([],camp,[{cid:71,href:'https://litnet.com/ru/book/x-b1?utm_litref=other'}]).utm,'');
 assert.equal(campaignPromoPrefill([],{id:71,track:'utm_litref={campaign_id}'}).utm,'');
});

test('sync imports one undated campaign record with no guessed referral URL, then date alone creates a task',()=>{
 const b=[{id:'b',title:'Вдова',direct:{link:'https://litnet.com/ru/book/x-b1'}}];
 const ad=[{cid:71,href:'https://litnet.com/ru/book/x-b1'}];
 const rows=campaignPromoImports([], [camp],ad,b,[],options.now);
 assert.equal(rows.length,1);assert.equal(rows[0].url,'');assert.equal(rows[0].expires,'');
 assert.equal(promoLinkTasks(rows,'2026-12-01').length,0);
 assert.equal(campaignPromoImports(rows,[camp],ad,b,[],options.now).length,0);
 const updated=saveCampaignPromo(rows,camp,b,{...input,url:''},{...options,id:rows[0].id});
 assert.equal(updated.id,rows[0].id);assert.equal(promoLinkTasks([updated],'2026-12-01')[0].date,'2026-12-06');
});
test('same UTM on several campaigns or already archived does not generate duplicate auto records',()=>{
 const b=[{id:'b',title:'Вдова',direct:{link:'https://litnet.com/ru/book/x-b1'}}];
 const ad=[{cid:71,href:'https://litnet.com/ru/book/x-b1'},{cid:72,href:'https://litnet.com/ru/book/x-b1'}];
 assert.equal(campaignPromoImports([], [camp,{...camp,id:72}],ad,b,[],options.now).length,0);
 assert.equal(campaignPromoImports([{id:'arch',utm:input.utm,status:'archived'}],[camp],ad,b,[],options.now).length,0);
});
