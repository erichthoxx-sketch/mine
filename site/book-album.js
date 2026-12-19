// Book-local contact sheets. Assets are top-level because both Pages builders
// already copy site/*.jpg; a subfolder would be absent on lanafreitag.ru.
const rolls = {
  b3: [['tropa-1','Впервые за тринадцать лет'], ['tropa-2','Ночной визит без стука'], ['tropa-3','Самый важный гость']],
  b2: [['alps-1','До первого глотка'], ['alps-2','Дальше вспышка не достает']],
  b1: [['widow-1','Один цветок с собой'], ['widow-2','Я заметила его только на фото']],
};
const alt = {
  'tropa-1':'Софа снимает в зеркале, пока Артем собирает ей волосы',
  'tropa-2':'Гнедой конь за окном ночью',
  'tropa-3':'Пес в бабочке на свадьбе',
  'alps-1':'Две руки у чашки кофе перед темным окном',
  'alps-2':'Ботинок на мокрой горной тропе',
  'widow-1':'Белая калла в руке в черной перчатке на заднем сиденье',
  'widow-2':'Мужчина в пальто в отражении дверного стекла',
};
// Keep unapproved photo sets out of the public markup until reviewed.
const visibleAlbums = new Set(['b3']);
const asset = key => './book-album-' + key + '.jpg';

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
