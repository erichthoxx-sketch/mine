import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTENT, normalize, houseCard, houseHomeCard, renderSite } from '../site/content.js';
import { publicContent } from '../site/public.js';
import { renderHousePreview, houseSlots } from '../site/house-preview.js';

const sample = () => normalize(structuredClone(DEFAULT_CONTENT));
test('closed house preview has two labelled sample windows when the catalogue is empty', () => {
  const view = renderHousePreview(sample(), {});
  assert.equal((view.match(/hp-window hp-lit/g) || []).length, 2);
  assert.match(view, /Коморка/);
  assert.match(view, /Записки/);
  assert.doesNotMatch(view, /[Пп]одписаться|[Пп]убликовать/);
});
test('one hidden book gives one lit window and its own cover in preview, but is absent publicly', () => {
  const c = sample();
  c.books.push({id:'secret',url:'secret',title:'Пример *названия*',series:'Высотка',hidden:true,cover:'cover'});
  c.houseNotes = [{title:'Записка',text:'<script>draft</script>'}];
  const view = renderHousePreview(c, {cover:'data:image/png;base64,AAAA'});
  assert.equal((view.match(/hp-window hp-lit/g) || []).length, 1);
  assert.match(view, /data-hp-book="secret"/);
  assert.match(view, /data:image\/png/);
  assert.doesNotMatch(view, /<script>|Место для обложки/);
  assert.equal(publicContent(c).books.some(b=>b.id==='secret'),false);
  assert.deepEqual(publicContent(c).houseNotes,[]);
});

test('two first windows are in different halves and columns; no duplicate slots', () => {
  for (const rng of [()=>0,()=>.9999,()=>.45]) {
    const slots=houseSlots(rng);
    assert.equal(new Set(slots).size,12);
    assert.ok(slots[0]<6 && slots[1]>=6);
    assert.notEqual(slots[0]%3,slots[1]%3);
  }
  assert.deepEqual(houseSlots(),houseSlots());
});

test('the travelling cat is one clickable entrance in the launch preview; normal rendering stays gated', () => {
  const c = sample();
  const hidden = publicContent(c);
  assert.doesNotMatch(renderSite(hidden).main, /hp-home-entry|M13%2025%20C7%2020/);
  const preview = houseHomeCard(hidden, { preview:true });
  assert.match(preview, /<button class="lnk hp-home-entry" type="button" data-hp-open><img[^>]*data:image\/svg\+xml,[^>]*alt=""[^>]*><span>/);
  assert.match(preview, /В Высотку/);
  const publicView = renderSite(publicContent(c, {visible:true})).main;
  assert.equal((publicView.match(/data:image\/svg\+xml,/g) || []).length, 1);
  assert.match(publicView, /<a class="lnk hp-home-entry" href="\.\/\?vysotka"><img/);
  assert.doesNotMatch(publicView, /data-hp-open/);
  const height = renderHousePreview(c,{});
  assert.equal((height.match(/M13%2025%20C7%2020/g) || []).length,1);
  assert.doesNotMatch(height, /<svg|house-cat.png|hp-cat-mark|hp-roof-cat/);
  assert.doesNotMatch(houseCard(c), /M13%2025%20C7%2020/);
});


test('Высотка: котик навигации — точно одобренный SVG, независимо от наличия файла на зеркале', async () => {
  const { heightCat } = await import('../site/height-favicon.js');
  const { readFileSync } = await import('node:fs');
  assert.equal(decodeURIComponent(heightCat.split(',').slice(1).join(',')), readFileSync(new URL('../site/vysotka-cat.svg',import.meta.url),'utf8').trim());
  const layout = readFileSync(new URL('../site/episode-layout.js',import.meta.url),'utf8');
  assert.doesNotMatch(layout, /src="\.\/vysotka-cat\.svg"/);
  assert.match(layout,/src="' \+ heightCat \+ '"/);
});

test('Высотка: приглашение открыть окна обращается к читательнице на вы', () => {
  const c=normalize(structuredClone(DEFAULT_CONTENT));
  c.books[0].series='Высотка';
  const page=renderHousePreview(c,{},houseSlots(),{publicView:true});
  assert.match(page,/Загляните в окно/);
  assert.doesNotMatch(page,/Загляни в светящиеся окна/);
});

import { storyOf, sampleText, sampleKey } from '../site/house-reading.js';
import { renderReader } from '../site/content.js';
const art={title:'Роман с проживанием',hook:'Издание'};
const previewBook={id:'r',url:'book',title:'Роман *с проживанием*',series:'Высотка',seriesNo:1};
test('Открытый выпуск без карточки получает ровно одно окно и штатную читалку',()=>{
  const c = sample(), story=storyOf(c,art);
  const view=renderHousePreview(c,{},houseSlots(),{publicView:true,story});
  assert.equal((view.match(/hp-window hp-lit/g)||[]).length,1);
  assert.equal((view.match(/href="\.\/\?chitat=vysotka-01"/g)||[]).length,2);
  assert.doesNotMatch(view,/Демо|Следить|Коморка<\/h2>|место для обложки|episode=book|Записки/);
  const book={...story.entry,frag:'Пролог\nТекст'};
  const reader=renderReader(c,{},sampleKey,book);
  assert.match(reader.main,/class="rd-txt"/);
  assert.match(reader.main,/data-rd="contents"/);
  assert.match(reader.main,/href="\.\/\?vysotka"/);
  assert.doesNotMatch(reader.main,/\?kniga=|episode-player/);
});
test('Открытый текст каталога имеет приоритет. У скрытых книг нет окон и следов закладок',()=>{
  const b = {...previewBook,frag:'Пролог\nМой текст',litnet:'https://litnet.com/'};
  const c={...sample(),books:[{...b,id:'hidden',title:'Тайна',hidden:true},b]};
  const story=storyOf(c,art);
  assert.match(houseHomeCard({...c,houseOn:true}),/href="\.\/\?chitat=book">Читать/);
  const view=renderHousePreview(c,{},houseSlots(),{publicView:true,story,state:{marks:{r:0,hidden:0}}});
  assert.equal(story.href,'./?chitat=book');
  assert.equal((view.match(/hp-window hp-lit/g)||[]).length,1);
  assert.match(view,/href="\.\/\?chitat=book&amp;mark=1"/);
  assert.doesNotMatch(view,/Тайна|https:\/\/litnet|episode=book/);
  assert.equal(storyOf({books:[{...b,frag:'Пролог'}]},art).href,'./?chitat=vysotka-01');
});
test('Свое окно для каждой истории и сохранение порядка при повторном визите',()=>{
  const c={...sample(),books:Array.from({length:19},(_,i)=>({...previewBook,id:'b'+i,url:'b'+i,title:'Книга '+i,frag:'Отрывок',seriesNo:19-i}))};
  const render=()=>renderHousePreview(c,{},houseSlots(),{publicView:true});
  const page=render();
  assert.equal(page,render());
  assert.equal((page.match(/hp-window hp-lit/g)||[]).length,19);
  assert.ok(page.indexOf('?chitat=b18"')<page.indexOf('?chitat=b17"'));
  for(const b of c.books) assert.equal(page.split('href="./?chitat='+b.url+'"').length-1,2);
});
test('При разборе выпуска в текст попадают только две книжные части, без игровых реплик',()=>{
  const fixture=', book={"prologue":["А"],"chapter":["Б"],"bonus":"скрыто"};\n';
  assert.equal(sampleText(fixture),'Пролог\nА\nГлава 1. Моя недвижимость\nНеделей раньше\nБ');
  assert.throws(()=>sampleText(', book={"prologue":[]};\n'));
});
