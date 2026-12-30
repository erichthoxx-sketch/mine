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
  assert.notDeepEqual(houseSlots(()=>0),houseSlots(()=>.99));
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
  assert.doesNotMatch(renderHousePreview(c,{}), /M13%2025%20C7%2020/);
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
  assert.match(page,/Загляните в светящиеся окна/);
  assert.doesNotMatch(page,/Загляни в светящиеся окна/);
});
