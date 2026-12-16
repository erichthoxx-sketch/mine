// Личное место чтения хранится на устройстве. Страницы предпросмотра в него не пишут.
import { esc, fmt, fragBlocks, houseCard } from './content.js';

const KEY = 'lanaSite.rd';
export const readState = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
};
export function remember(patch) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readState(), ...patch })); return true; }
  catch { return false; }
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, Number(x) || 0));
const percentage = (k) => Math.floor(clamp(k, 0, 1) * 100);
const href = (b) => './?chitat=' + encodeURIComponent(b.url);
export function readingShelf(c, compact = false, preview = false) {
  const s = preview ? {} : readState(), active = c.books.filter((b) => !b.hidden && fragBlocks(b.frag).length);
  const recent = active.find((b) => b.url === s.last || b.id === s.lastId);
  const marks = active.filter((b) => Number.isInteger(s.marks?.[b.id]));
  const resume = recent && s.pos?.[recent.url] < 1 ? `<div class="resume">
    <div class="lbl">Сейчас читаю</div><h2>${fmt(recent.title, false)}</h2>
    <small>${percentage(s.pos[recent.url])}% фрагмента</small>
    <progress max="100" value="${percentage(s.pos[recent.url])}"></progress>
    <a class="btn btn-dark" href="${href(recent)}">Продолжить чтение　→</a></div>` : '';
  if (compact) return resume;
  const first = active.find((b) => b.status === 'writing') || active[0];
  const next = c.houseOn && s.follow && c.houseNotes?.[0]?.id !== s.latest && c.houseNotes?.length;
  return `<div class="local-shelf">${resume || (first ? `<div class="resume"><div class="lbl">С чего начать</div>
      <h2>${fmt(first.title, false)}</h2><a class="btn btn-dark" href="${href(first)}">Читать фрагмент　→</a></div>` : '')}
    <details ${marks.length ? 'open' : ''}><summary>Мои закладки<small>${marks.length}　⌄</small></summary>
    ${marks.map((b) => `<a class="house-note" href="${href(b)}&amp;mark=1"><span>${fmt(b.title, false)}</span><span aria-hidden="true">→</span></a>`).join('') || '<p>Нажмите на значок закладки вверху читалки. Место сохранится в этом браузере.</p>'}
    </details>${next ? '<a href="./?vysotka" class="house-note">Новая записка консьержки →</a>' : ''}
    ${houseCard(c)}</div>`;
}

const seen = new Set();
let dispose;
export function reader(book, preview, goal) {
  dispose?.();
  const art = document.querySelector('.rd-txt'), root = document.querySelector('.rd');
  document.body.classList.toggle('is-reader', !!root);
  if (!root || !book || !art) return;
  const id = book.id, url = book.url;
  const saved = preview ? {} : readState();
  const signal = new AbortController();
  const q = (selector) => root.querySelector(selector);
  const panel = q('dialog'), mark = q('[data-rd="mark"]'), output = q('output');
  const bar = document.querySelector('.rd-prog i'), items = [...art.children];
  const prefs = { fs: clamp(saved.fs || 19, 15, 30), night: !!saved.night,
    white: !!saved.white, sans: !!saved.sans, leading: clamp(saved.leading || 1.65, 1.4, 2) };
  let bookmark = saved.marks?.[id], timer, notice, frame, page, ready = false;
  const track = (event) => {
    const key = event + ':' + id;
    if (!preview && !seen.has(key)) { seen.add(key); goal(event, { book: url }); }
  };
  const msg = (t) => {
    clearTimeout(notice);
    q('.rd-flash').textContent = t;
    notice = setTimeout(() => { q('.rd-flash').textContent = ''; }, 2300);
  };
  function apply() {
    document.body.classList.toggle('rd-night', prefs.night);
    document.body.classList.toggle('rd-white', prefs.white && !prefs.night);
    art.style.setProperty('--rd-fs', prefs.fs + 'px');
    art.style.lineHeight = prefs.leading;
    art.style.fontFamily = prefs.sans ? 'var(--f-body)' : '';
    q('[data-rd="night"]').setAttribute('aria-pressed', prefs.night);
    const size = q('[data-size]');
    if (size) size.textContent = prefs.fs + ' px';
    for (const [k, yes] of Object.entries({ serif: !prefs.sans, sans: prefs.sans,
      paper: !prefs.white && !prefs.night, white: prefs.white && !prefs.night, dark: prefs.night,
      tight: prefs.leading === 1.45, normal: prefs.leading === 1.65, wide: prefs.leading === 1.9 })) {
      q(`[data-rd="${k}"]`)?.setAttribute('aria-pressed', yes);
    }
  }
  // Двоичный поиск первого видимого абзаца, относительное место внутри него.
  function position() {
    const rect = art.getBoundingClientRect(), y = q('.rd-top').getBoundingClientRect().height + 12;
    let lo = 0, hi = items.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid].getBoundingClientRect().bottom <= y) lo = mid + 1;
      else hi = mid;
    }
    const p = items[lo].getBoundingClientRect(), bottom = innerHeight - q('.rd-dock').offsetHeight;
    const k = rect.bottom <= bottom + 1 ? 1 : clamp((y - rect.top) / Math.max(1, rect.height - bottom + y), 0, 0.999);
    return { i: lo, portion: clamp((y - p.top) / Math.max(1, p.height), 0, 1), k, top: scrollY < 2 };
  }
  function jump(pos) {
    if (!pos) return;
    const part = items[pos.i]?.getBoundingClientRect();
    const y = q('.rd-top').getBoundingClientRect().height + 12;
    const r = art.getBoundingClientRect();
    const delta = part ? part.top + part.height * clamp(pos.portion, 0, 1) - y : r.top + pos.k * (r.height - innerHeight * 0.6);
    scrollTo({ top: pos.top ? 0 : scrollY + delta, behavior: 'instant' });
  }
  function save() {
    if (!ready || preview || !page) return;
    const s = readState();
    remember({ last: url, lastId: id, pos: { ...s.pos, [url]: page.k }, anchors: { ...s.anchors, [id]: page } });
  }
  function update() {
    if (!ready) return;
    page = position();
    output.value = percentage(page.k) + '%';
    bar.style.width = output.value;
    mark.setAttribute('aria-pressed', bookmark === page.i);
    if (page.k === 1) track('fragment_end');
    else if (page.k >= 0.5) track('fragment_half');
    clearTimeout(timer);
    timer = setTimeout(save, 250);
  }
  function open(type) {
    const contents = type === 'contents';
    q('#rd-title').textContent = contents ? 'Оглавление' : 'Оформление';
    const button = (k, label) => `<button data-rd="${k}">${label}</button>`;
    const go = (i, label) => `<button data-rd="jump" data-i="${i}">${esc(label)}</button>`;
    panel.querySelector('section').innerHTML = contents ? `<div class="rd-list">${go(-1, 'В начало фрагмента')}
      ${items[bookmark] ? go(bookmark, 'Моя закладка') : ''}
      ${items.map((x, i) => x.tagName === 'H2' ? go(i, x.textContent) : '').join('')}</div>` :
      `Размер букв<div>${button('minus','А−')}<span data-size></span>${button('plus','А+')}</div>
       Шрифт<div>${button('serif','Книжный')}${button('sans','Простой')}</div>
       Интервал<div>${button('tight','1,45')}${button('normal','1,65')}${button('wide','1,9')}</div>
       Фон<div>${button('paper','Бумага')}${button('white','Белый')}${button('dark','Ночь')}</div>`;
    apply(); panel.showModal();
  }
  root.onclick = (e) => {
    const btn = e.target.closest('[data-rd]'), action = btn?.dataset.rd;
    if (e.target === panel || action === 'close') return panel.close();
    if (!action) {
      if (art.contains(e.target) && !String(getSelection())) root.classList.toggle('quiet-read');
      return;
    }
    if (['type', 'contents'].includes(action)) return open(action);
    if (action === 'jump') {
      panel.close();
      const i = Number(btn.dataset.i);
      jump({ i, top: i === -1 }); update(); return;
    }
    const at = position();
    if (action === 'mark') {
      bookmark = bookmark === at.i ? undefined : at.i;
      const ok = preview || remember({ marks: { ...readState().marks, [id]: bookmark } });
      msg(!ok ? 'Нет доступа к памяти браузера' : bookmark == null ? 'Закладка снята' : 'Закладка сохранена');
      if (ok && bookmark != null) track('bookmark');
    } else {
      if (action === 'night') prefs.night = !prefs.night;
      if (['white', 'paper', 'dark'].includes(action)) { prefs.night = action === 'dark'; prefs.white = action === 'white'; }
      if (['sans', 'serif'].includes(action)) prefs.sans = action === 'sans';
      if (['tight', 'normal', 'wide'].includes(action)) prefs.leading = { tight: 1.45, normal: 1.65, wide: 1.9 }[action];
      if (['plus', 'minus'].includes(action)) prefs.fs = clamp(prefs.fs + (action === 'plus' ? 1 : -1), 15, 30);
      if (!preview) remember(prefs);
      apply(); jump(at);
    }
    update();
  };
  const options = { passive: true, signal: signal.signal };
  addEventListener('scroll', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); }, options);
  addEventListener('resize', () => { if (ready) { jump(page); update(); } }, options);
  addEventListener('pagehide', () => { update(); save(); }, options);
  dispose = () => { save(); signal.abort(); cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(notice); };
  apply(); track('fragment_start');
  const wanted = new URLSearchParams(location.search).has('mark') && items[bookmark] ? { i: bookmark } :
    saved.anchors?.[id] || (saved.pos?.[url] > 0.02 ? { k: saved.pos[url] } : null);
  requestAnimationFrame(() => {
    if (signal.signal.aborted) return;
    if (!preview && wanted && wanted.k !== 1) jump(wanted);
    ready = true; update();
    document.fonts?.ready.then(() => { if (!signal.signal.aborted && !preview) { jump(page); update(); } });
  });
}
