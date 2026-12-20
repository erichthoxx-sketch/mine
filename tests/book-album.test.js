import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderBook, renderReader, normalize } from '../site/content.js';
import { renderBookAlbum } from '../site/book-album.js';
const samples=[
  ['b3','zverinaya-tropa-dlya-dvoih','tropa',['Впервые за тринадцать лет','Ночной визит без стука','Самый важный гость']],
  ['b2','alpiyskiy-razvod','alps',['Ты меня отпустишь весной?','За несколько дней до Сванетии','Верхняя кнопка']],
  ['b1','razvod-dlya-chernoy-vdovy','widow',['Уже передумал','Ты глянь, обувает','Месмер все видел','В одном экземпляре','Слушаю вас','На меня смотри']],
];
test('book album is immediately after visible excerpt, and only on requested books',()=>{
  let books=samples.map(([id,slug])=>({id,slug,title:'Книга '+id,excerpt:'Фрагмент для проверки.',frag:'Начало.',litnet:'https://litnet.com/ru/book/test-b123'}));
  books.push({id:'b4',slug:'another',title:'Другая книга',excerpt:'Обычный отрывок.',frag:'Начало.'});
  const data=normalize({books,bookOrder:['quotes','excerpt','cycle'],bookHide:[]});
  for(const [id,slug,prefix,captions] of samples){
    const h=renderBook(data,{},slug).main;
    assert.match(h,/<h2 class="bk-h">Отрывок<\/h2>[\s\S]*?<\/section>\n<section class="bk-sec bk-album"/);
    const section=h.split('data-book-album="'+id+'"')[1].split('</section>')[0];
    assert.equal((section.match(/<figure class="bk-album-photo">/g)||[]).length,captions.length);
    assert.doesNotMatch(section,/<(?:a|button|dialog)\b|data-album-open|\bdownload\b/i);
    assert.deepEqual([...section.matchAll(/<figcaption[^>]*>([^<]+)<\/figcaption>/g)].map(m=>m[1]),captions);
    const images=[...section.matchAll(/<img src="\.\/([^"?]+)(?:\?[^"]*)?" alt="[^"]+"/g)].map(m=>m[1]);
    assert.deepEqual(images,captions.map((_,i)=>`book-album-${prefix}-${i+1}.jpg`));
    for (const name of images) assert.equal(readFileSync(new URL('../site/'+name,import.meta.url)).readUInt16BE(0),0xffd8);
    assert.equal(renderBookAlbum({id,hidden:true}),'');
    assert.doesNotMatch(section,/[Ёё]/);
    assert.match(h,/\/ru\/reader\/test-b123/);
    assert.doesNotMatch(renderReader(data,{},slug).main,/data-book-album/);
    assert.doesNotMatch(renderBook({...data,bookHide:['excerpt']},{},slug).main,/data-book-album/);
  }
  assert.doesNotMatch(renderBook(data,{},'another').main,/data-book-album/);
  assert.equal(renderBookAlbum({id:'constructor'}),'');
});

