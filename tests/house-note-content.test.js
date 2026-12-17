import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNoteBody, noteVideoUrl } from '../site/house-note-content.js';
import { DEFAULT_CONTENT, renderHouse } from '../site/content.js';
import { renderHousePreview } from '../site/house-preview.js';

const text='# Заголовок\n\nСтарая *записка* и **акцент**.\n\n- пункт\n- ещё\n\n> цитата\n\n![Фото](data:image/webp;base64,AAAA)\n\n@[Ролик](https://rutube.ru/video/7716bd3e665725c3c008ae7ab4ff02e2/)';
test('записка: прежний текст и новые элементы отображаются одинаково во всех представлениях',()=>{
  const html=renderNoteBody(text);
  for(const s of ['<h2>Заголовок</h2>','<em>записка</em>','<strong>акцент</strong>','<ul><li>пункт</li><li>ещё</li></ul>','<blockquote>цитата</blockquote>','src="data:image/webp;base64,AAAA"','https://rutube.ru/play/embed/7716bd3e665725c3c008ae7ab4ff02e2'])assert.ok(html.includes(s),s);
  const c={...DEFAULT_CONTENT,houseNotes:[{id:'one',title:'Записка',text}]};
  assert.ok(renderHouse(c,{},'one').main.includes(html));
  assert.ok(renderHousePreview(c,{}).includes(html));
});
test('записка: произвольный HTML, SVG, JS и сторонний iframe не исполняются',()=>{
  const html=renderNoteBody('<script>alert(1)</script>\n\n![плохая](data:image/svg+xml;base64,AAAA)\n\n[плохо](javascript:alert)\n\n@[ссылка](https://youtube.com.example.test/watch?v=dQw4w9WgXcQ)');
  assert.doesNotMatch(html,/<script|<iframe|<img|href="javascript:/i);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/https:\/\/youtube\.com\.example\.test\//);
  assert.equal(noteVideoUrl('https://vkvideo.ru/video-100_200'),'https://vkvideo.ru/video_ext.php?oid=-100&id=200');
  assert.match(renderNoteBody('@[Видео](https://example.test/x.mp4)'),/<video .* controls/);
});
