// Book-local contact sheets. Assets are top-level because both Pages builders
// already copy site/*.jpg; a subfolder would be absent on lanafreitag.ru.
const rolls = {
  b3: [['tropa-1','Впервые за тринадцать лет'], ['tropa-2','Ночной визит без стука'], ['tropa-3','Самый важный гость']],
  b2: [['alps-1','Ты меня отпустишь весной?'], ['alps-2','За несколько дней до Сванетии'], ['alps-3','Верхняя кнопка']],
  b1: [
    ['widow-1','Уже передумал'], ['widow-2','Ты глянь, обувает'], ['widow-3','Месмер все видел'],
    ['widow-4','В одном экземпляре'], ['widow-5','Слушаю вас'], ['widow-6','На меня смотри'],
  ],
};
const alt = {
  'tropa-1':'Софа снимает в зеркале, пока Артем собирает ей волосы',
  'tropa-2':'Гнедой конь за окном ночью',
  'tropa-3':'Пес в бабочке на свадьбе',
  'alps-1':'Надя смотрит на склонившегося к ней Дато. Из кармана его рубашки под ее ладонью виден край расписки.',
  'alps-2':'Надя в белой рубашке смеется на фоне огней вечернего Тбилиси.',
  'alps-3':'Сквозь стекло машины видно, как Дато застегивает верхнюю кнопку на куртке Нади. На вершины гор падает первый свет.',
  'widow-1':'Марта в черном шелковом платье снимает их отражение. Глеб наклонился к ее уху.',
  'widow-2':'Глеб придерживает Марту за щиколотку, пока она надевает черную лаковую туфлю. На переднем плане белые каллы.',
  'widow-3':'Рыжий Месмер свесил передние лапы с колен Златы. Она подперла подбородок рукой с мужскими часами.',
  'widow-4':'Марта целует Глеба на фоне нарисованной Риги.',
  'widow-5':'Марта занимается йогой между двумя выставочными гробами. На коврике перед ней звонит телефон.',
  'widow-6':'Глеб ведет Марту в танце. Она запрокинула голову и смотрит на него.',
};
// Keep unapproved photo sets out of the public markup until reviewed.
const visibleAlbums = new Set(['b3','b2','b1']);
const asset = key => './book-album-' + key + '.jpg' + (key.startsWith('tropa-') ? '' : '?v=2');

// All strings are the fixed editorial captions above, not saved user input.
export function renderBookAlbum(book) {
  const photos = !book?.hidden && visibleAlbums.has(book?.id) && Object.hasOwn(rolls, book?.id) && rolls[book.id];
  if (!photos) return '';
  return '<section class="bk-sec bk-album" data-book-album="' + book.id +
    '" aria-label="На карте памяти"><div class="wrap bk-two"><h2 class="bk-h bk-album-title">На карте памяти</h2>' +
    '<ul class="bk-album-grid" role="list">' + photos.map(([key, caption]) =>
      '<li class="bk-album-card"><figure class="bk-album-photo">' +
      '<img src="' + asset(key) + '" alt="' + alt[key] + '" loading="lazy" decoding="async" draggable="false">' +
      '<figcaption class="bk-album-caption">' + caption +
      '</figcaption></figure></li>'
    ).join('') + '</ul></div></section>';
}
