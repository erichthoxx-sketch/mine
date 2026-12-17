import { cover, esc, fmt } from './content.js';

// Only called from the editor iframe; no draft copy is bundled into the site.
export function housePreviewBooks(c) {
  return c.books.filter(b => String(b.series || '').trim().toLowerCase() === 'высотка')
    .sort((a,b) => (Number(a.seriesNo) || 999) - (Number(b.seriesNo) || 999));
}
const demo = [1,2].map(n => ({id:'sample-'+n,title:'Место для обложки '+n,sample:true}));
const placement = [6, 25, 16, 36, 12, 31, 3, 21, 28, 39, 8, 33, 18, 2, 27, 15, 24, 5, 37, 10, 20, 1, 38, 13, 30, 11, 34, 17, 29, 0, 35, 7, 26, 4, 23, 9, 22, 14, 32, 19];
const cat = '<svg aria-hidden="true" viewBox="0 0 42 34" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M12 27c-7 1-10-4-7-8m8 10c-4-4-4-8-1-12l1-8 5 4c2-1 5-1 7 0l5-4v8c4 4 4 10 1 12m-13-9h.1m7 0h.1m-6 4c2 2 4 2 6 0M11 30h25"/></svg>';
export function renderHousePreview(c, imgs) {
  const real = housePreviewBooks(c);
  const items = real.length ? real : demo;
  const count = Math.max(40, Math.ceil(items.length/5)*5);
  const positions = [...placement, ...Array.from({length:count-40}, (_,i) => i+40)];
  const windows = new Map(items.map((b,i) => [positions[i],b]));
  const key = b => esc(b.url || b.id);
  const facade = Array.from({length:count}, (_,i) => {
    const b=windows.get(i);
    if (!b) return '<span class="hp-window" aria-hidden="true"></span>';
    return b.sample
      ? '<a class="hp-window hp-lit" href="#hp-'+key(b)+'" aria-label="'+esc(b.title)+'"></a>'
      : '<button type="button" class="hp-window hp-lit" data-hp-book="'+key(b)+'" aria-label="'+esc(b.title.replaceAll('*',''))+'"></button>';
  }).join('');
  const cards = items.map(b => b.sample
    ? '<div class="hp-card" id="hp-'+key(b)+'"><div class="hp-empty">Обложка</div><small>Демо</small><span>'+esc(b.title)+'</span></div>'
    : '<button type="button" class="hp-card" data-hp-book="'+key(b)+'">'+cover(b,imgs,c.name)+'<span>'+fmt(b.title)+'</span></button>').join('');
  const notes = (c.houseNotes || []).map(n => '<article><h3>'+fmt(n.title)+'</h3>'+String(n.text || '').split(/\n\s*\n/).map(p=>'<p>'+fmt(p)+'</p>').join('')+'</article>').join('');
  return `<section class="wrap hp"><header class="hp-top"><span class="lbl">Авторский цикл</span><h1>Высотка</h1></header>
  <div class="hp-layout"><aside class="hp-building" aria-label="Дом и окна романов">
    <svg class="hp-roof" aria-hidden="true" viewBox="0 0 250 111" fill="none" stroke="currentColor" stroke-width="1.15"><path d="M30 109V82h26V68h30V54h17V40h15V25h7V6m0 19h8v15h13v14h17v14h31v14h25v27M20 110h210M56 77h138M86 63h77M103 48h43M118 33h15M37 92h176M49 103h152"/><path opacity=".36" d="M22 106h207M60 74h130M106 52h38M31 85h24m140 0h23M123 12h5"/></svg>
    <div class="hp-facade">${facade}</div>
    <details class="hp-door"><summary>${cat}<span>Коморка</span></summary><p>Кот здесь.</p></details>
  </aside><div class="hp-content">
    <h2>Романы цикла</h2><p class="hp-lead">${fmt(c.houseText)}</p>
    ${real.length?'':'<p class="hp-caption">Два демонстрационных окна. Обложки появятся, когда в цикл добавятся книги.</p>'}
    <div class="hp-books">${cards}</div>
    <section class="hp-notes" id="hp-notes"><span class="lbl">Из жизни Дома</span><h2>Записки <i>консьержки</i></h2>
      ${notes || '<p class="hp-caption">Здесь будет открытая записка. Черновик можно добавить в этой вкладке админки.</p>'}
    </section>
  </div></div></section>`;
}
