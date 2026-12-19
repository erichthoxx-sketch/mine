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
const asset = key => './book-album-' + key + '.jpg';

// All strings are the fixed editorial captions above, not saved user input.
export function renderBookAlbum(book) {
  const photos = !book?.hidden && Object.hasOwn(rolls, book?.id) && rolls[book.id];
  if (!photos) return '';
  return '<section class="bk-sec bk-album" data-book-album="' + book.id +
    '" aria-label="На карте памяти"><div class="wrap bk-two"><h2 class="bk-h bk-album-title">На карте памяти</h2>' +
    '<ul class="bk-album-grid" role="list">' + photos.map(([key, caption]) =>
      '<li class="bk-album-card"><a class="bk-album-open" data-album-open aria-label="Открыть фото: ' + caption + '" href="' + asset(key) + '">' +
      '<img src="' + asset(key) + '" alt="' + alt[key] + '" loading="lazy" decoding="async">' +
      '<span class="bk-album-caption">' + caption +
      '</span><span class="bk-album-enlarge" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 12l8-8M5 4h7v7"/></svg></span></a></li>'
    ).join('') + '</ul></div></section>';
}

// Delegate once at document level. Hydrating or swapping a book page does not
// require replacing listeners; the open viewer survives a #top redraw.
export function bindBookAlbum(root = document) {
  let dialog, opener, photos, pos, galleryKey, finger;
  function show() {
    const link = photos[pos], img = dialog.querySelector('img');
    const caption = link.querySelector('.bk-album-caption').textContent;
    img.src = link.href;
    img.alt = link.querySelector("img").alt;
    dialog.querySelector('#bk-album-caption').textContent = caption;
    dialog.querySelector('[data-album-count]').textContent = (pos + 1) + ' / ' + photos.length;
    const dl = dialog.querySelector('[download]');
    dl.href = link.href;
    dl.download = new URL(link.href).pathname.split('/').pop();
  }
  function move(delta) { pos = (pos + delta + photos.length) % photos.length; show(); }
  function makeViewer() {
    const d = root.createElement('dialog');
    d.className = 'bk-album-viewer';
    d.setAttribute('aria-labelledby', 'bk-album-caption');
    d.innerHTML = '<div class="bk-album-view-body"><button class="bk-album-close" type="button" aria-label="Закрыть" autofocus>×</button>' +
      '<div class="bk-album-stage"><img alt=""></div><div class="bk-album-tools">' +
      '<p id="bk-album-caption"></p><div class="bk-album-actions">' +
      '<button class="bk-album-prev" type="button" aria-label="Предыдущий кадр">←</button>' +
      '<span data-album-count aria-live="polite"></span>' +
      '<button class="bk-album-next" type="button" aria-label="Следующий кадр">→</button>' +
      '<a download>Скачать фото ↓</a></div></div></div>';
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.querySelector('.bk-album-close').addEventListener('click', () => d.close());
    d.querySelector('.bk-album-prev').addEventListener('click', () => move(-1));
    d.querySelector('.bk-album-next').addEventListener('click', () => move(1));
    d.addEventListener('close', () => {
      const current = Array.from(root.querySelectorAll('[data-book-album]'))
        .find(node => node.dataset.bookAlbum === galleryKey);
      const focus = opener?.isConnected ? opener : current?.querySelector('[data-album-open]');
      focus?.focus({ preventScroll: true });
    });
    d.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); move(e.key === 'ArrowLeft' ? -1 : 1);
    });
    const stage = d.querySelector('.bk-album-stage');
    stage.addEventListener('touchstart', e => { finger = e.changedTouches[0]; }, { passive: true });
    stage.addEventListener('touchend', e => {
      if (!finger) return;
      const end = e.changedTouches[0], dx = end.clientX - finger.clientX, dy = end.clientY - finger.clientY;
      finger = null;
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
    }, { passive: true });
    if (typeof d.showModal !== 'function') return null;
    root.body.append(d);
    return d;
  }
  root.addEventListener('click', e => {
    const hit = e.target?.closest?.('[data-album-open]');
    if (!hit || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (!dialog) dialog = makeViewer();
    if (!dialog) return; // still a normal link in older browsers
    const section = hit.closest('[data-book-album]');
    if (!section) return;
    photos = Array.from(section.querySelectorAll('[data-album-open]'));
    pos = photos.indexOf(hit);
    if (pos < 0) return;
    galleryKey = section.dataset.bookAlbum;
    opener = hit;
    e.preventDefault();
    show();
    if (!dialog.open) dialog.showModal();
  });
}

