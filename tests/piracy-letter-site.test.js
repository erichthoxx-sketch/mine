import {test} from 'node:test';
import assert from 'node:assert/strict';
import {letterSite,letterFormal,letterHost} from '../writer/js/piracy.js';
const f={id:'synthetic',host:'copy.example.com',url:'https://copy.example.com/book?chapter=2',title:'Тестовый роман',status:'new'};
const book={title:'Тестовый роман',link:'https://publisher.example.com/novel'};
const m={pen:'Псевдоним Автора',name:'Не для письма',email:'author@example.com'};
const day='2026-12-25', at='2026-12-23T12:00:00Z';
const render=(extra={},b=book)=>letterSite({...f,...extra},b,m,day);
test('full and paid owner confirmations describe only the observed scope, exact finding/original and requested period',()=>{
 const full=render({ownerEvidence:{kind:'full',at},evidence:{original:'https://official.example.com/novel?edition=2'}});
 const paid=render({ownerEvidence:{kind:'paid',at}});
 for(const letter of [full,paid]){
  assert.match(letter.subject,/^ДОСУДЕБНАЯ ПРЕТЕНЗИЯ/);
  assert.match(letter.body,/23\.12\.2026/);
  assert.match(letter.body,/https:\/\/copy\.example\.com\/book\?chapter=2/);
  assert.match(letter.body,/ТРЕБУЮ:\n1\. В течение 24 часов/);
  assert.match(letter.body,/жалобы хостинг-провайдеру и в поисковые системы/);
  assert.match(letter.body,/суд за защитой исключительного права/);
  assert.match(letter.body,/ст\. 1301 и 1252\.1 ГК РФ/);
  assert.match(letter.body,/Псевдоним Автора/);
  assert.doesNotMatch(letter.body,/Не для письма|Страница сохранена|не давала никому|уголовн|правоохранительные|[0-9] 000 000|удалить.*аннотаци|ст\. 15\.7|досудебного порядка/);
 }
 assert.match(full.body,/полную копию произведения/);
 assert.match(full.body,/https:\/\/official\.example\.com\/novel\?edition=2/);
 assert.doesNotMatch(full.body,/publisher\.example\.com/);
 assert.match(paid.body,/платную главу произведения/);
 assert.match(paid.body,/https:\/\/publisher\.example\.com\/novel/);
 assert.doesNotMatch(paid.body,/полную копию|весь текст/);
});
test('legacy and unconfirmed findings do not claim a full copy or fabricate inspection date, screenshot or original',()=>{
 const legacy=render({sure:true,via:'manual',status:'sent',sentAt:at});
 assert.match(legacy.body,/ранее было выявлено/); assert.doesNotMatch(legacy.body,/полную копию|платную главу|23\.12\.2026/);
 const hinted=render({evidence:{allegation:'full_hint',original:f.url}}, {title:'Тестовый роман',link:'javascript:bad()'});
 assert.match(hinted.subject,/возможное нарушение/);
 assert.match(hinted.body,/Получены сведения о возможном размещении/);
 assert.match(hinted.body,/Официальную ссылку могу уточнить/);
 assert.doesNotMatch(hinted.body,/полную копию|Снимок указанной|javascript:/);
 const future=render({ownerEvidence:{kind:'full',at:'2027-01-01T10:00:00Z'}});
 assert.doesNotMatch(future.body,/полную копию/);
});
test('only separately saved image with matching header and date supports mention, not attachment or entire-text claim',()=>{
 // Tiny synthetic PNG image, not a document/page from the user.
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
 const valid=render({ownerScreenshot:{data:image,at}});
 assert.match(valid.body,/Снимок указанной страницы сохранен в моих материалах/);
 assert.doesNotMatch(valid.body,/приложен|полную копию/);
 for(const ownerScreenshot of [{data:image},{data:image,at:'bad'},{data:image,at:'2027-01-01T00:00:00Z'},{data:'data:image/png;base64,SGVsbG8=',at},{data:image.replace('png','jpeg'),at}]){
  assert.doesNotMatch(render({ownerScreenshot}).body,/Снимок указанной/);
 }
});
test('other letter generators still independent, no new details or mutations',()=>{
 const snapshot=JSON.stringify([f,book,m]);render();assert.equal(JSON.stringify([f,book,m]),snapshot);
 assert.match(letterFormal(f,book,m,day).body,/паспорт/);
 assert.match(letterHost(f,book,m,day).body,/ДОСУДЕБНАЯ|претензи|copyright/i);
});
