import { heightCat } from './height-favicon.js';
import { bookHref, esc } from './content.js';

// Подставляем только доступные данные. Ссылка с котом ведет в тот же Дом в режиме предпросмотра.
export function mountLayout(root, { book, photo, read, play, goal, title, hook }, bookKey) {
  if (root.querySelector('[data-vn]')) return;
  const promo = root.querySelector('.hp-home-promo');
  const books = root.querySelector('.hp-content > .hp-books');
  const card = root.querySelector('.bk .bk-top');
  const clean = String(title || book?.title || '').replaceAll('*','').trim().replace(/\s+/g,' ');
  const [first, ...rest] = clean.split(' ');
  const heading = esc(first) + (rest.length ? ' <em>' + esc(rest.join(' ')) + '</em>' : '');
  const target = book && (book.url || book.id) ? esc(bookHref(book)) : '';
  const menu = '<img src="' + heightCat + '" alt="" width="42" height="48"><span>В Высотку</span><span aria-hidden="true">→</span>';
  const cat = promo?.querySelector('[data-hp-open]')
    ? '<button class="vn-cat hp-home-entry" type="button" data-hp-open>' + menu + '</button>'
    : '<a class="vn-cat hp-home-entry" href="./?vysotka">' + menu + '</a>';
  const top = withCat => '<div class="vn-kicker">' + (withCat ? cat : '') + '<span>Визуальная новелла</span></div>';
  const start = read || play('book','Читать начало');
  const margo = play('margo','Играть за Марго'), roman = play('roman','Играть за Романа');
  const lead = hook ? '<p>' + esc(hook) + '</p>' : '';
  const sides = place => `<section class="vn-pair" data-vn="${place}">
    ${top(place !== 'house')}
    <h2>По обе стороны <em>стойки</em></h2>
    <p>Марго за стойкой. Роман в машине у подъезда. С кого начнем?</p>
    <div class="vn-actions">${place === 'house' ? start : ''}${margo}${roman}</div>
  </section>`;
  if (promo) {
    // Книга на первом экране уже есть — второй портрет не нужен.
    const above = promo.previousElementSibling?.querySelector('.feat')?.dataset.title;
    if (above && book && (above === book.url || above === book.id)) {
      promo.outerHTML = '<div class="wrap">' + sides('home') + '</div>';
    } else {
      const portrait = photo ? `<img src="${esc(photo)}" alt="" decoding="async">` : '';
      const image = !portrait ? '' : target
        ? `<a class="vn-photo" href="${target}" aria-label="О книге «${esc(clean)}»">${portrait}</a>`
        : `<div class="vn-photo">${portrait}</div>`;
      promo.outerHTML = `<section class="vn-feature house-card" data-vn="home" aria-labelledby="vn-title">
        <div class="wrap vn-grid${image ? '' : ' vn-no-photo'}">
          ${top(true)}
          ${image}
          <div class="vn-copy">
            <h2 id="vn-title">${target ? '<a href="' + target + '">' + heading + '</a>' : heading}</h2>
            ${lead}
            <div class="vn-actions">${start}${margo}</div>
          </div>
        </div>
      </section>`;
      const img = root.querySelector('.vn-photo img');
      if (img) {
        const fallback = () => {
          img.closest('.vn-grid')?.classList.add('vn-no-photo');
          img.parentNode?.remove();
        };
        img.addEventListener('error', fallback, {once:true});
        if (img.complete && !img.naturalWidth) fallback();
      }
    }
  } else if (books) {
    books.insertAdjacentHTML('beforebegin', sides('house'));
    const stub = root.querySelector('#hp-komorka > p');
    if (stub) stub.outerHTML = `<div data-vn="shelf"><p>Здесь можно вернуться к своей закладке на этом устройстве.</p>
      <div class="vn-actions">${play('margo','Марго')}${play('roman','Роман')}</div></div>`;
  } else if (card && book && bookKey && (bookKey === book.url || bookKey === book.id)) {
    card.insertAdjacentHTML('afterend', '<div class="wrap">' + sides('book') + '</div>');
  }
  for (const link of root.querySelectorAll('[data-vn] [data-vn-pov]')) {
    link.addEventListener('click', () => goal?.('episode_open', {
      pov:link.dataset.vnPov, place:link.closest('[data-vn]').dataset.vn
    }));
  }
}
