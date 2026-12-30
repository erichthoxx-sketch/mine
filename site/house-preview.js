import { renderNoteBody } from './house-note-content.js';
import { bookHref, cover, esc, fmt } from './content.js';
import { heightCat } from './height-favicon.js';
import { inHouse, textAvailable, readingHref, readLink } from './house-reading.js';

export function housePreviewBooks(c) {
  return c.books.filter(inHouse)
    .sort((a,b) => (Number(a.seriesNo) || 999) - (Number(b.seriesNo) || 999));
}
const demo = [1,2].map(n => ({id:'sample-'+n,title:'Место для обложки '+n,sample:true}));
// Порядок книг задается в админке. Окна занимают те же места при повторном визите.
export const houseSlots = () => [1,6,5,9,3,8,2,10,0,7,4,11];
const number = i => String(i + 1).padStart(2,'0');
const label = b => esc(b.title.replaceAll('*',''));
const key = b => esc(b.url || b.id);
const icon = '<i class="hp-pane" aria-hidden="true"></i>';

function facade(items, placement) {
  const rows = Math.max(4, Math.ceil(items.length / 3));
  const H = 1870 + 228*(rows-4);
  // Координаты стекла на оригинале 724 × 2172. Свет за переплетом, кнопка крупнее стекла.
  const panes = items.map(({b,href,index}, i) => {
    const slot = placement[i] ?? i, row = Math.floor(slot/3), col = slot%3;
    const x = [181,364,545.5][col], y = [1036,1278,1506.5,1731][row] ?? 1954+228*(row-4);
    const height = [132,132,127,122][row] ?? 126;
    const style = '--x:'+x/7.24+'%;--y:'+y/H*100+'%;--glass:'+height/H*100+'%;--small-x:'+([364,181,545.5][i%3]/7.24)+'%';
    const attrs = 'class="hp-window hp-lit" data-col="'+col+'" data-hp-index="'+i+'" style="'+style+'" aria-label="Окно '+number(index)+' · '+label(b)+'"';
    const tip = '<span aria-hidden="true">'+label(b)+'</span>';
    return href ? '<a '+attrs+' href="'+esc(href)+'">'+tip+'</a>'
      : '<button type="button" '+attrs+' data-hp-book="'+key(b)+'">'+tip+'</button>';
  }).join('');
  const tiles = Array.from({length:Math.max(0,rows-5)},(_,i)=>'<span class="hp-tail" style="top:'+((2070+i*228)/H*100)+'%;height:'+(230/H*100)+'%"></span>').join('');
  return `<aside class="hp-building" aria-label="Дом и окна романов">
    <div class="hp-cut" id="hp-full"><div class="hp-facade" style="--h:${H}">
      <span class="hp-pencil" aria-hidden="true"></span>${tiles}${panes}</div></div>
    <div class="hp-under">${items.length?'<span class="hp-hint">'+(items.length>1?'Загляните в светящиеся окна':'Загляните в окно')+'</span>':''}
    <button class="hp-toggle" type="button" data-hp-toggle aria-expanded="false" aria-controls="hp-full">Весь Дом ↓</button></div>
  </aside>`;
}
function komorka(items, state) {
  const links = items.filter(({b,read}) => read && (Number.isInteger(state.marks?.[b.id]) ||
    (state.pos?.[b.url] > 0 && state.pos[b.url] < 1))).map(({b,read}) =>
    '<a href="'+esc(read)+(Number.isInteger(state.marks?.[b.id])?'&amp;mark=1':'')+'"><span>'+label(b)+'</span> →</a>');
  return `<details id="hp-komorka" class="hp-shelf"><summary><img src="${heightCat}" width="42" height="48" alt="">Коморка</summary>
    <div class="hp-marks"><strong>Мои закладки</strong>${links.join('')}<div class="hp-game-marks"></div>
    ${links.length?'':'<p>Здесь появятся ваши закладки с этого устройства.</p>'}</div></details>`;
}

export function renderHousePreview(c, imgs, placement = houseSlots(), {publicView = false, story, state = {}} = {}) {
  const real = housePreviewBooks(c).filter(b => !publicView || !b.hidden);
  if (story && !story.book) real.unshift(story.entry);
  const list = publicView || real.length ? real : demo;
  const items = list.map((b,index) => {
    const paired = b.id === story?.entry.id;
    const read = paired ? story.href : textAvailable(b) ? readingHref(b) : '';
    const href = read || (publicView ? bookHref(b) : b.sample ? '#hp-'+key(b) : '');
    return { b, index, paired, read, href };
  });
  const cards = items.map(({b,index,paired,read}) => {
    const catalog = !b.sample && (!paired || story.book);
    const info = !catalog ? '' : publicView ? '<a class="lnk" href="'+esc(bookHref(b))+'">О книге</a>'
      : '<button type="button" class="lnk" data-hp-book="'+key(b)+'">О книге</button>';
    const illustration = catalog && b.cover && imgs[b.cover] ? cover(b,imgs,c.name) : '';
    const hook = b.tagline || (paired && story.hook);
    return `<article class="hp-story" id="hp-${key(b)}" data-hp-index="${index}">
      <div class="hp-story-main">${illustration}<div class="hp-copy">
        <div class="hp-number">${icon}Окно ${number(index)}</div>
        <h2>${fmt(paired && !b.title.includes('*') ? b.title.replace(/^Роман (с проживанием)$/i,'Роман *$1*') : b.title)}</h2>
        ${hook?'<p>'+fmt(hook)+'</p>':''}
        ${read || info ? '<div class="hp-read">'+(read?readLink(read):'')+info+'</div>':''}
      </div></div>${paired?'<div class="hp-episode"></div>':''}
    </article>`;
  }).join('');
  const notes = (c.houseNotes || []).map(n => publicView
    ? '<a class="house-note" href="./?vysotka='+encodeURIComponent(n.id)+'"><span>'+esc(n.title)+'</span><span aria-hidden="true">→</span></a>'
    : '<article class="hn-body"><h3>'+fmt(n.title)+'</h3>'+renderNoteBody(n.text)+'</article>').join('');
  return `<section class="wrap hp" id="hp-roof">
    <header class="hp-top"><div class="hp-heading"><h1>Высотка</h1>${komorka(items,state)}</div>
      ${c.houseText?'<p class="hp-lead">'+fmt(c.houseText)+'</p>':''}</header>
    ${facade(items,placement)}
    <div class="hp-content">
      ${publicView || real.length?'':'<p class="hp-caption">В предпросмотре показаны два демонстрационных окна.</p>'}
      <div class="hp-books">${cards}</div>
      ${notes || !publicView && !real.length ? '<section class="hp-notes" id="hp-notes"><h2>Записки <i>консьержки</i></h2>'+notes+'</section>':''}
      ${items.length>1 || notes?'<a class="lnk hp-roof-link" href="#hp-roof">На крышу ↑</a>':''}
    </div></section>`;
}

// Наведение и клавиатура связывают окно с названием. Касание сразу открывает историю.
export function connectHouse(root) {
  const block = root.querySelector('.hp');
  if (!block) return;
  const shelf = block.querySelector('.hp-shelf');
  shelf.addEventListener('keydown', e => {
    if (e.key === 'Escape' && shelf.open) { shelf.open = false; shelf.querySelector('summary').focus(); }
  });
  shelf.addEventListener('focusout', e => {
    if (e.relatedTarget && !shelf.contains(e.relatedTarget)) shelf.open = false;
  });
  for (const el of block.querySelectorAll('[data-hp-index]')) {
    const pair = block.querySelectorAll('[data-hp-index="'+el.dataset.hpIndex+'"]');
    const set = on => pair.forEach(x => x.classList.toggle('hp-active',on));
    for (const event of ['pointerenter','focusin']) el.addEventListener(event, () => set(true));
    for (const event of ['pointerleave','focusout']) el.addEventListener(event, () => set(false));
  }
}
