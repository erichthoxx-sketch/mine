import test from 'node:test';
import assert from 'node:assert/strict';
import {chapterFromExport} from '../writer/js/chapter-export.js';
const title='Глава 19', lead='Начало главы.', chapter=title+'\n'+lead+'\nПоследняя строка.';
const meta={title,lead,chars:chapter.replace(/\n/g,'').length};
test('Экспорт: точная глава среди служебных вкладок и других глав',()=>{
  const text='Промт\nГлава 19\nНеправильный текст\n\nГлава 18\nДругая глава\n\n'+chapter;
  assert.equal(chapterFromExport('\uFEFF'+text.replace(/\n/g,'\r\n'),meta),chapter);
});
test('Экспорт: нельзя выбрать дубль, неполный или несверенный текст',()=>{
  assert.equal(chapterFromExport(chapter+'\n\n'+chapter,meta),null);
  assert.equal(chapterFromExport(chapter.slice(0,-1),meta),null);
  assert.equal(chapterFromExport(chapter,{title,chars:meta.chars}),null);
  assert.equal(chapterFromExport(chapter,{...meta,chars:meta.chars-1}),null);
});
