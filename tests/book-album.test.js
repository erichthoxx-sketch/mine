import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBook, renderReader, normalize } from '../site/content.js';
import { renderBookAlbum } from '../site/book-album.js';
const samples=[
  ['b3','zverinaya-tropa-dlya-dvoih','tropa',3,'Впервые за тринадцать лет'],
  ['b2','alpiyskiy-razvod','alps',0,'Дальше вспышка не достает'],
  ['b1','razvod-dlya-chernoy-vdovy','widow',0,'Я заметила его только на фото'],
];
test('book album is immediately after visible excerpt, and only on requested books',()=>{
  let books=samples.map(([id,slug])=>({id,slug,title:'Книга '+id,excerpt:'Фрагмент для проверки.',frag:'Начало.',litnet:'https://litnet.com/ru/book/test-b123'}));
  books.push({id:'b4',slug:'another',title:'Другая книга',excerpt:'Обычный отрывок.',frag:'Начало.'});
  const data=normalize({books,bookOrder:['quotes','excerpt','cycle'],bookHide:[]});
  for(const [id,slug,prefix,count,required] of samples){
    const h=renderBook(data,{},slug).main;
    if(!count){
      assert.doesNotMatch(h,/data-book-album|book-album-(?:alps|widow)/);
      assert.match(h,/Отрывок/);
      assert.match(h,/\/ru\/reader\/test-b123/);
      continue;
    }
    assert.match(h,/<h2 class="bk-h">Отрывок<\/h2>[\s\S]*?<\/section>\n<section class="bk-sec bk-album"/);
    const section=h.split('data-book-album="'+id+'"')[1].split('</section>')[0];
    assert.equal((section.match(/<figure class="bk-album-photo">/g)||[]).length,count);
    assert.doesNotMatch(section,/<(?:a|button|dialog)\b|data-album-open|\bdownload\b/i);
    assert.ok(section.includes(required));
    assert.match(section,new RegExp('book-album-'+prefix+'-1\\.jpg'));
    assert.doesNotMatch(section,/[Ёё]/);
    assert.match(h,/\/ru\/reader\/test-b123/);
    assert.doesNotMatch(renderReader(data,{},slug).main,/data-book-album/);
    assert.doesNotMatch(renderBook({...data,bookHide:['excerpt']},{},slug).main,/data-book-album/);
  }
  assert.doesNotMatch(renderBook(data,{},'another').main,/data-book-album/);
  assert.equal(renderBookAlbum({id:'b1',hidden:true}),'');
  assert.equal(renderBookAlbum({id:'constructor'}),'');
});

