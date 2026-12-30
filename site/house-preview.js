import { renderNoteBody } from './house-note-content.js';
import { bookHref, cover, esc, fmt } from './content.js';

// Only called from the editor iframe; no draft copy is bundled into the site.
export function housePreviewBooks(c) {
  return c.books.filter(b => String(b.series || '').trim().toLowerCase() === 'высотка')
    .sort((a,b) => (Number(a.seriesNo) || 999) - (Number(b.seriesNo) || 999));
}
const demo = [1,2].map(n => ({id:'sample-'+n,title:'Место для обложки '+n,sample:true}));
const column = (rand) => Math.min(2,Math.floor(rand()*3));
export function houseSlots(rand = Math.random) {
  const x = column(rand);
  const first = Math.min(1,Math.floor(rand()*2))*3 + x;
  const second = (2+Math.min(1,Math.floor(rand()*2)))*3 + (x+1+Math.min(1,Math.floor(rand()*2)))%3;
  return [first,second,...Array.from({length:12},(_,i)=>i).filter(i=>i!==first&&i!==second)];
}
const cat = '<svg aria-hidden="true" viewBox="0 0 42 34" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M12 27c-7 1-10-4-7-8m8 10c-4-4-4-8-1-12l1-8 5 4c2-1 5-1 7 0l5-4v8c4 4 4 10 1 12m-13-9h.1m7 0h.1m-6 4c2 2 4 2 6 0M11 30h25"/></svg>';
export function renderHousePreview(c, imgs, placement = houseSlots(), {publicView = false} = {}) {
  const real = housePreviewBooks(c).filter(b=>!publicView || !b.hidden);
  const items = publicView ? real : real.length ? real : demo;
  const positions = items.map((_,i) => placement[i] ?? i);
  const rows = Math.max(4,Math.ceil(items.length/3));
  const H = 1414 + 228*(rows-2);
  const key = b => esc(b.url || b.id);
  const windowLink = (b, attrs) => publicView
    ? '<a '+attrs+' href="'+esc(bookHref(b))+'"></a>'
    : b.sample ? '<a '+attrs+' href="#hp-'+key(b)+'"></a>'
      : '<button type="button" '+attrs+' data-hp-book="'+key(b)+'"></button>';
  const facade = items.map((b,i) => {
    const row=Math.floor(positions[i]/3), col=positions[i]%3;
    const x=[180,363,545][col]/7.24, y=([1035,1269,1496,1726,1952][row] || 1952+228*(row-4))/H*100;
    const attrs = 'class="hp-window hp-lit" style="--x:'+x+'%;--y:'+y+'%" aria-label="'+esc(b.title.replaceAll('*',''))+'"';
    return windowLink(b, attrs);
  }).join('');
  // A crop of the same approved art: the first two stories stay discoverable on a small screen.
  const quickWindows = items.slice(0,2).map((b,i) => {
    const x = [180,363,545][positions[i]%3]/7.24;
    const y = ([1035,1269][i]-886)/540*100;
    return windowLink(b, 'class="hp-window hp-window-quick" style="--x:'+x+'%;--y:'+y+'%" aria-label="'+esc(b.title.replaceAll('*',''))+'"');
  }).join('');
  const tiles = Array.from({length:Math.max(0,rows-5)},(_,i)=>'<span class="hp-tail" style="top:'+((2070+i*228)/H*100)+'%;height:'+(230/H*100)+'%"></span>').join('');
  const cards = items.map(b => publicView
    ? '<a class="hp-card" href="'+esc(bookHref(b))+'">'+cover(b,imgs,c.name)+'<span>'+fmt(b.title)+'</span></a>'
    : b.sample ? '<div class="hp-card" id="hp-'+key(b)+'"><div class="hp-empty">Обложка</div><small>Демо</small><span>'+esc(b.title)+'</span></div>'
      : '<button type="button" class="hp-card" data-hp-book="'+key(b)+'">'+cover(b,imgs,c.name)+'<span>'+fmt(b.title)+'</span></button>').join('');
  const notes = (c.houseNotes || []).map(n => publicView
    ? '<a class="house-note" href="./?vysotka='+encodeURIComponent(n.id)+'"><span>'+esc(n.title)+'</span><span>→</span></a>'
    : '<article class="hn-body"><h3>'+fmt(n.title)+'</h3>'+renderNoteBody(n.text)+'</article>').join('');
  return `<section class="wrap hp"><header id="hp-roof" class="hp-top"><span class="lbl">Авторский цикл</span><h1>Высотка</h1></header>
  <div class="hp-layout"><aside class="hp-building" aria-label="Дом и окна романов">
    <div class="hp-quick">
      <p class="hp-quick-lead">${items.length?'Загляните в светящиеся окна. За каждым — история.':'В окнах скоро зажжётся свет.'}</p>
      <div class="hp-quick-art">${quickWindows}</div>
      <div class="hp-actions">
        <a class="hp-door" href="#hp-komorka">${cat}<span>Коморка</span></a>
        <button class="hp-toggle" type="button" data-hp-toggle aria-expanded="false" aria-controls="hp-full">Показать весь Дом</button>
      </div>
    </div>
    <div class="hp-full" id="hp-full"><div class="hp-facade" style="--h:${H};--cat-y:${857/H*100}%">
      <span class="hp-pencil" aria-hidden="true"></span>${tiles}${facade}
      <a class="hp-roof-cat" href="#hp-komorka" aria-label="Найти кота"></a></div>
    <a class="hp-door hp-full-door" href="#hp-komorka">${cat}<span>Коморка</span></a></div>
  </aside><div class="hp-content">
    <h2>Романы цикла</h2><p class="hp-lead">${fmt(c.houseText)}</p>
    ${publicView || real.length?'':'<p class="hp-caption">Два демонстрационных окна. Обложки появятся, когда в цикл добавятся книги.</p>'}
    <div class="hp-books">${cards}</div>
    <section class="hp-notes" id="hp-notes"><span class="lbl">Из жизни Дома</span><h2>Записки <i>консьержки</i></h2>
      ${notes || (publicView?'<p class="hp-caption">Здесь появятся записки о жильцах Дома.</p>':'<p class="hp-caption">Здесь будет открытая записка. Черновик можно добавить в этой вкладке админки.</p>')}
    </section><section id="hp-komorka" class="hp-notes"><span class="lbl">Высотка</span><h2>Коморка</h2>
      <img class="hp-cat-mark" alt="Кот" src="./house-cat.png"><p>Здесь читательница сможет найти свои закладки.</p></section>
    <a class="lnk hp-roof-link" href="#hp-roof">На крышу ↑</a>
  </div></div></section>`;
}
