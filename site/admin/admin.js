import { episodeControls, changeEpisode } from './episode-control.js';
import { chapterControls, scheduleChapter, cancelChapter } from './chapter-queue.js';
import { closeEpisode, banner, matches, episodeText } from '../episode.js';
import { trialStore } from './trial.js';
const params = new URLSearchParams(location.search);
const trial = params.has('demo');
const launchPreview = params.get('view') === 'house-home';
const initialView = launchPreview || params.get('view') === 'house' ? 'house' : 'home';
// Админка сайта: блоки (порядок, скрыть, удалить, добавить), книги, цвета, общее.
// Всё сохраняется само через секунду после правки; справа — живой сайт.
import { moscowDate, promoBooks, tone, TONES, PLATFORMS, bookLinks, fragBlocks, BLOCKS, BOOK_GROUPS, PALETTES, STATUS, DEFAULT_CONTENT, normalize, newBlock, newBook, newId, colors, esc, seriesList, slugify, raffleFriday, drawRaffle, BOOK_SECTIONS, bookOrder, writingBook, withUtm } from '../content.js';
import { openStore, authError } from './store.js';
import { RULES } from './rules.js';
import { PROPOSALS } from '../proposals.js';
import { renderNoteBody, NOTE_RICH_PREFIX } from '../house-note-content.js';

const app = document.getElementById('app');
const S = { store: null, user: null, phase: 'boot', content: null, imgs: {}, tab: initialView, mode: launchPreview ? 'house-home' : initialView, size: 'phone', open: null, adding: false, pasting: false, pv: initialView === 'house', save: 'ok', pvBook: '', subs: null, subsErr: '', raf: null, drawn: null };

const ICON = {
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const plain = (s) => String(s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
const TYPE_NOTE = {
  hero: 'Большая фраза и книга справа', marquee: 'Строка под первым экраном', book: 'Одна книга с аннотацией и кнопкой',
  series: 'Цикл: книги встают сами по номеру', start: 'Несколько книг на выбор', books: 'Все книги с фильтром по циклам', quote: 'Цитата из книги на тумане',
  about: 'Фото, текст и цифры', tg: 'Тёмная полоса с кнопкой', now: 'Книга, которую пишу, и «Читать на Литнете»', text: 'Заголовок и абзацы',
};

// Вышла новая версия админки — открытая вкладка обновится сама, когда всё сохранено и ничего не печатается
const MY_V = (/[?&]v=([^&]+)/.exec(import.meta.url) || [])[1] || '';
async function checkVersion() {
  if (S.save !== 'ok' || S.house?.noteDirty || S.house?.settingsDirty || S.house?.busy || document.activeElement?.matches?.('input,textarea')) return;
  try {
    const t = await (await fetch(location.pathname + '?vc=' + Date.now(), { cache: 'no-store' })).text();
    const v = (/admin\.js\?v=([^"'&]+)/.exec(t) || [])[1];
    if (v && v !== MY_V) location.reload();
  } catch { /* нет сети — проверим позже */ }
}
if (!trial && MY_V && MY_V !== '__V__') { setInterval(checkVersion, 120000); addEventListener('focus', checkVersion); }
// «Мастерская» могла обновить книги сайта (аннотация, фрагмент) — при возвращении во вкладку берём свежее, если здесь ничего не правится
// При возврате из iframe в панель событие focus опережает click. Если перерисовать
// панель в этот момент, нажатая кнопка будет удалена до срабатывания.
let fromHousePreview = false;
addEventListener('blur', () => {
  fromHousePreview = S.tab === 'house' && document.activeElement?.id === 'pv';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) fromHousePreview = false;
});
addEventListener('focus', async () => {
  if (fromHousePreview) { fromHousePreview = false; return; }
  if (trial || S.phase !== 'ready' || S.save !== 'ok' || document.activeElement?.matches?.('input,textarea')) return;
  if (S.tab === 'house') refreshHouse();
  try {
    const d = await S.store.load();
    if (d.owner !== 'me' || !d.content || S.save !== 'ok') return;
    const fresh = normalize(d.content);
    if (JSON.stringify(fresh) !== JSON.stringify(S.content)) { S.content = fresh; S.imgs = d.imgs || S.imgs; renderEditor(); preview(); }
  } catch { /* нет сети — оставим как есть */ }
});

// ---------- запуск ----------
(async () => {
  try { const source = await openStore(); S.store = trial ? trialStore(source) : source; } catch { app.innerHTML = '<div class="boot">Нет интернета — обновите страницу.</div>'; return; }
  S.store.onUser((u) => { S.user = u; if (!u) { closeEpisode(); S.house = freshHouse(); S.phase = 'login'; render(); } else loadAll(); });
})();

async function loadAll() {
  S.phase = 'loading'; render();
  try {
    const d = await S.store.load();
    if (d.owner === 'other') { S.phase = 'other'; render(); return; }
    S.content = normalize(d.content);
    S.imgs = d.imgs || {};
    S.phase = 'ready'; render();
    if (S.tab === 'house') refreshHouse();
    if (!trial) cleanImgs();
    loadSubs();
    loadRaf();
  } catch (e) {
    S.phase = /permission/i.test(e?.code || e?.message || '') ? 'rules' : 'neterr';
    render();
  }
}

async function loadSubs() {
  try { S.subs = await S.store.listSubs(); S.subsErr = ''; } catch (e) { S.subs = []; S.subsErr = /permission/i.test(e?.code || e?.message || '') ? 'rules' : 'net'; }
  if (['sub','home'].includes(S.tab)) renderEditor();
}

// Сколько промокодов в запасе — числом в содержимое сайта (сами коды видит только владелица): без них подарок читательницам не показывается
function syncStock() {
  if (!S.raf || S.raf.err) return;
  const available = rafBooks().filter((b) => S.raf.stored[b.id]?.length).map((b) => b.id);
  const n = available.reduce((sum, id) => sum + S.raf.stored[id].length, 0);
  if (Number(S.content.rafStock || 0) === n && JSON.stringify(S.content.rafAvailable || []) === JSON.stringify(available)) return;
  S.content.rafStock = n;
  S.content.rafAvailable = available;
  changed();
}
// Розыгрыш: кто какую книгу хочет, промокоды, победы. До обновления правил Firebase — подсказка обновить
async function loadRaf() {
  try {
    const [entries, wins, codes] = await Promise.all([S.store.listRaffle(), S.store.listWins(), S.store.getCodes()]);
    S.raf = { entries, wins, codes, stored: structuredClone(codes) };
    syncStock();
  } catch (e) { S.raf = { err: /permission/i.test(e?.code || e?.message || '') ? 'rules' : 'net', entries: [], wins: [], codes: {} }; }
  if (['raf','home'].includes(S.tab)) renderEditor();
}
const todayIso = moscowDate;
const dmy = (t) => String(t || '').slice(0, 10).split('-').reverse().join('.');
const rafBooks = () => promoBooks(S.content);

// Картинки, которые больше нигде не стоят (заменили обложку, удалили книгу), убираем при следующем входе
function cleanImgs() {
  const used = new Set([...S.content.books.flatMap((b) => [b.cover, ...(b.collage || [])]), ...S.content.blocks.map((b) => b.photo)].filter(Boolean));
  for (const id of Object.keys(S.imgs)) if (!used.has(id)) { delete S.imgs[id]; S.store.delImg(id).catch(() => {}); }
}

// ---------- экраны ----------
function render() {
  if (S.phase !== 'ready') document.querySelector('.adm')?.remove();
  if (S.phase === 'boot' || S.phase === 'loading') { app.innerHTML = '<div class="boot">Загрузка…</div>'; return; }
  if (S.phase === 'login') { app.innerHTML = loginHtml(); return; }
  if (S.phase === 'rules') { app.innerHTML = rulesHtml(); return; }
  if (S.phase === 'other') {
    app.innerHTML = `<div class="card"><h1 class="card-h">Сайт <i>занят</i></h1><p>Этот сайт закреплён за другой почтой. Войдите той почтой, с которой открывали админку в первый раз.</p><div><button class="btn line" data-act="out">Выйти</button></div></div>`;
    return;
  }
  if (S.phase === 'neterr') {
    app.innerHTML = `<div class="card"><h1 class="card-h">Нет <i>связи</i></h1><p>Не получилось загрузить сайт. Проверьте интернет.</p><div><button class="btn" data-act="retry">Попробовать ещё раз</button></div></div>`;
    return;
  }
  if (!document.querySelector('.adm')) {
    app.innerHTML = `<div class="adm${trial ? ' trial' : ''}">
      ${trial ? '<div class="trial-bar"><b>Пробный режим</b><span>Изменения исчезнут после обновления</span><button data-act="resetTrial">Сбросить</button></div>' : ''}
      <aside class="ed">
        <div class="ed-top"><span class="logo">${esc(S.content.name || 'Сайт')}</span><span class="sp"></span><span class="saved" id="saved"></span></div>
        <nav class="tabs" role="tablist" id="tabs"></nav>
        <div class="ed-body" id="body"></div>
      </aside>
      <section class="pv"><div class="pv-bar"></div><iframe id="pv" title="Как выглядит сайт" src="../index.html?preview=1"></iframe></section>
      <nav class="mtabs" id="mtabs"></nav>
    </div>`;
  }
  renderEditor();
}

// ---------- предложенные тексты (site/proposals.js): было → станет ----------
const plainKey = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
function propTarget(at) {
  const [kind, a, f] = at;
  if (kind === 'site') return { o: S.content, f: a };
  if (kind === 'block') return { o: S.content.blocks.find((b) => b.type === a && !b.hidden) || S.content.blocks.find((b) => b.type === a), f };
  if (kind === 'book') return { o: S.content.books.find((b) => plain(b.title).toLowerCase().includes(String(a).toLowerCase())), f };
  return {};
}
const star = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<i>$1</i>').replace(/\n/g, '<br>');
const propKey = (p) => p.at.join(':') + ':' + plainKey(p.to).slice(0, 40);
function pendingProps() {
  const skip = new Set(S.content.propSkip || []);
  return PROPOSALS.filter((p) => { const t = propTarget(p.at); return t.o && !skip.has(propKey(p)) && plainKey(t.o[t.f]) === plainKey(p.from) && plainKey(p.from) !== plainKey(p.to); });
}
function propTab() {
  const list = pendingProps();
  if (!list.length) return '<p class="note">Новых предложений нет.</p><div class="links"><button class="quiet" data-act="tab" data-t="blocks">← К блокам</button></div>';
  return `<p class="note">Тексты, которые я предлагаю поправить. Примите или оставьте как было — каждое отдельно или все сразу. Принятое сразу видно справа, «Вернуть» — в уведомлении.</p>
    <div class="links" style="margin-bottom:6px"><button class="btn" data-act="propAll">Принять все · ${list.length}</button><button class="quiet" data-act="tab" data-t="blocks">Потом</button></div>
    ${list.map((p, i) => `<div class="prop"><div class="prop-w">${esc(p.where)}</div>
      <div class="prop-old">${star(p.from)}</div>
      <div class="prop-new">${star(p.to)}</div>
      <div class="links"><button class="btn line" data-act="propOk" data-i="${PROPOSALS.indexOf(p)}">Принять</button><button class="quiet" data-act="propNo" data-i="${PROPOSALS.indexOf(p)}">Оставить как было</button></div></div>`).join('')}`;
}

function renderEditor() {
  const tabs = [['home','Обзор'], ['books','Книги'], ['blocks','Главная'], ['look','Цвета'], ['house','Высотка'], ['cab','Кабинет'], ['sub','Подписка'], ['raf','Пятница'], ['more','Ещё']];
  toolbar();
  document.getElementById('tabs').innerHTML = tabs.map(([k, n]) => `<button role="tab" aria-selected="${S.tab === k}" data-act="tab" data-t="${k}">${n}</button>`).join('');
  document.getElementById('mtabs').innerHTML = `<button aria-selected="${!S.pv}" data-act="pv" data-v="0">Правка</button><button aria-selected="${S.pv}" data-act="pv" data-v="1">Сайт</button>`;
  document.querySelector('.adm').classList.toggle('show-pv', S.pv);
  document.querySelector('.ed-top .logo').textContent = S.content.name || 'Сайт';
  const body = document.getElementById('body');
  const nProp = S.tab === 'prop' ? 0 : pendingProps().length;
  body.innerHTML = (nProp ? `<button class="prop-bar" data-act="tab" data-t="prop">Новые тексты для сайта: ${nProp} — посмотреть</button>` : '') + ({ home: overview, house: houseTab, prop: propTab, blocks: blocksTab, books: booksTab, sub: subTab, look: lookTab, cab: cabTab, raf: rafTab, more: moreTab }[S.tab] || blocksTab)();
  body.querySelectorAll('textarea').forEach(grow);
  if (S.tab === 'books') {
    document.getElementById('search-books').value = S.term || '';
    document.getElementById('filter-books').value = S.filter || 'all';
    filterBooks();
  }
  if (S.toTop) { body.scrollTop = 0; S.toTop = false; }
  if (S.jump) {
    const field = body.querySelector(`[data-k="${S.jump}"]`) || body.querySelector('.row.open');
    const group = field?.closest('details');
    if (group) group.open = true;
    field?.scrollIntoView({ block:'center' }); S.jump = '';
  }
  applyColors();
  status();
}

function loginHtml() {
  return `<form class="login" data-form="login"><div class="login-box">
    <div class="mist-line"></div>
    <h1>${trial ? 'Пробный режим' : 'Сайт · админка'}</h1>
    ${trial ? '<p class="note">Войдите как обычно. Правки останутся в этой вкладке.</p>' : ''}
    <label class="f"><span>Почта</span><input id="l-email" type="email" autocomplete="email" required></label>
    <label class="f"><span>Пароль</span><input id="l-pw" type="password" autocomplete="current-password" required></label>
    <div class="err" id="l-err"></div>
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap"><button class="btn" type="submit">Войти</button><button class="quiet" type="button" data-act="reset">Забыли пароль?</button></div>
  </div></form>`;
}

function rulesHtml() {
  return `<div class="card">
    <div class="mist-line"></div>
    <h1 class="card-h">Один раз: <i>разрешить сайт</i></h1>
    <p>Чтобы сайт показывал ваши тексты всем читателям, а менять их могли только вы, Firebase нужно новое правило. Это делается один раз.</p>
    <ol>
      <li>Нажмите «Скопировать правила».</li>
      <li>Откройте <a href="https://console.firebase.google.com/project/dohody-6d6dd/firestore/rules" target="_blank" rel="noopener">Firebase → Firestore → Правила</a>.</li>
      <li>Выделите там весь текст, вставьте скопированный и нажмите «Опубликовать».</li>
      <li>Вернитесь сюда и нажмите «Готово, проверить».</li>
    </ol>
    <div style="display:flex;gap:12px;flex-wrap:wrap"><button class="btn" data-act="copyRules">Скопировать правила</button><button class="btn line" data-act="retry">Готово, проверить</button></div>
    <pre id="rules-text">${esc(RULES)}</pre>
    <div><button class="quiet" data-act="out">Выйти</button></div>
  </div>`;
}

// ---------- вкладки ----------
const bookTitle = (id) => plain(S.content.books.find((b) => b.id === id)?.title);
function blockSummary(b) {
  if (b.type === 'book' || b.type === 'now' || (b.type === 'hero' && !b.title)) return bookTitle(b.book) || (b.type === 'hero' ? '—' : `пишу сейчас: ${plain(writingBook(S.content.books.filter((x) => !x.hidden))?.title || '—')}`);
  if (b.type === 'start') return (b.books || []).map(bookTitle).filter(Boolean).join(', ') || plain(b.title);
  return plain(b.title || b.text || b.items || b.label || '') || '—';
}

function row({ id, scope, i, n, title, sum, off, thumb, body }) {
  const open = S.open === id;
  return `<div class="row${open ? ' open' : ''}${off ? ' off' : ''}">
    <div class="row-h">
      <button class="row-main" data-act="open" data-id="${id}" aria-expanded="${open}">${thumb || ''}<b>${esc(title)}</b><span data-lab="${id}">${esc(sum)}</span></button>
      <button class="ico" data-act="move" data-s="${scope}" data-id="${id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Выше" title="Выше">${ic('up')}</button>
      <button class="ico" data-act="move" data-s="${scope}" data-id="${id}" data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Ниже" title="Ниже">${ic('down')}</button>
      <button class="ico" data-act="hide" data-s="${scope}" data-id="${id}" aria-label="${off ? 'Показать' : 'Скрыть'}" title="${off ? 'Скрыто — показать' : 'Скрыть с сайта'}">${ic(off ? 'eyeOff' : 'eye')}</button>
      <button class="ico" data-act="del" data-s="${scope}" data-id="${id}" aria-label="Удалить" title="Удалить">${ic('trash')}</button>
    </div>
    ${open ? `<div class="row-b">${body()}</div>` : ''}
  </div>`;
}

function blocksTab() {
  const bl = S.content.blocks;
  return `<p class="note">Нажмите на блок, чтобы изменить. Стрелки — порядок на сайте, глаз — скрыть, не удаляя.</p>
    <div class="list">${bl.map((b, i) => row({
      id: b.id, scope: 'block', i, n: bl.length, title: BLOCKS[b.type].name, sum: blockSummary(b), off: b.hidden,
      body: () => BLOCKS[b.type].fields.map((f) => field('block', b, f)).join(''),
    })).join('')}</div>
    ${S.adding ? `<div class="types">${Object.entries(BLOCKS).map(([t, d]) => `<button data-act="addBlock" data-t="${t}"><b>${d.name}</b><small>${TYPE_NOTE[t]}</small></button>`).join('')}</div>
      <button class="quiet" data-act="adding" style="margin-top:12px">Отмена</button>`
    : '<button class="add" data-act="adding">+ Добавить блок</button>'}`;
}

function thumb(b) {
  const src = b.cover && S.imgs[b.cover];
  return src ? `<img class="thumb" src="${esc(src)}" alt="">` : '<span class="thumb ph"></span>';
}

function overview() {
  const c = S.content, bs = c.books.filter((b) => !b.hidden), r = S.raf;
  const jump = (tab, text) => `<button data-act="tab" data-t="${tab}">${text}</button>`;
  const fri = raffleFriday(todayIso());
  const issue = (b, k, label) => `<button class="task" data-act="edit" data-id="${esc(b.id)}" data-field="${k}">
    <span>${esc(plain(b.title))}</span><b>${label} →</b></button>`;
  const todo = bs.flatMap((b) => [
    !bookLinks(b).length && issue(b, 'litnet', 'Где читать'),
    !fragBlocks(b.frag).length && issue(b, 'frag', 'Добавить фрагмент'),
    !b.cover && issue(b, 'cover', 'Добавить обложку'),
  ]).filter(Boolean);
  return `<div class="dash">
    <div class="dash-top"><h2>Обзор сайта</h2><a href="../" target="_blank" rel="noopener">На сайт ↗</a></div>
    ${trial ? '<p class="note">Это копия сайта без адресов и кодов. Откройте «Цвета» или «Книги» и посмотрите, как меняется экран справа. На телефоне нажмите «Сайт» внизу.</p>' :
      '<a class="try-link" href="./?demo=1" target="_blank" rel="noopener">Попробовать без публикации ↗</a>'}
    <div class="metrics">${jump('books', `<b>${bs.length}</b> На сайте`)}${jump('books', `<b>${bs.filter((b) => fragBlocks(b.frag).length).length}</b> С фрагментом`)}${jump('sub', `<b>${S.subs && !S.subsErr ? S.subs.length : '—'}</b> Подписчицы`)}</div>
    <div class="shortcuts"><button data-act="addBook">＋ Книга</button>${jump('house', 'Записка')}${jump('look','Цвета')}<button data-act="backup">Скачать копию</button></div>
    <section><h3>Пятница · ${dmy(fri)}</h3>
      <p>${!c.cabOn ? 'Кабинет выключен' : !c.raffleOn ? 'Розыгрыш выключен' : c.raffleLast === fri ? 'Подарок вручён' : 'Розыгрыш включён'} · ${r?.err ? 'нет доступа к запасу' : r ? `заявок ${r.entries.filter((e) => e.book).length}` : 'обновляю данные…'}</p>
      ${r && !r.err ? rafBooks().map((b) => `<p class="stock"><span>${esc(plain(b.title))}</span><b>${r.codes[b.id]?.length || 'Нет кодов'}</b></p>`).join('') || '<p>Нужна книга с открытой ссылкой на Литнет.</p>' : ''}
      <div class="shortcuts">${jump('raf','К розыгрышу →')}${!c.cabOn ? jump('cab','Настроить кабинет') : ''}</div>
    </section>
    <section><h3>Стоит проверить · ${todo.length}</h3>${todo.join('') || '<p>У всех опубликованных книг есть обложка, фрагмент и ссылка.</p>'}</section>
    <section><h3>Площадки</h3>${PLATFORMS.map(([,n]) => `<p class="stock"><span>${n}</span><b>${bs.filter((b) => bookLinks(b).some(([name]) => name === n)).length || 'Скрыто'}</b></p>`).join('')}
      <p>Количество книг с видимыми кнопками. Адреса и переключатели находятся в каждой книге в разделе «Где читать».</p>
      <div class="shortcuts">${jump('books','Открыть книги →')}</div></section>
    <details><summary>Что измерять в Метрике</summary><p>fragment_start — открыли читалку, fragment_half — дошли до середины, fragment_end — виден конец, bookmark — поставили закладку, read — ушли на площадку. Для нового цикла есть house_follow, house_calendar и house_share.</p></details>
  </div>`;
}

const cabTeaser = 'В Москве есть Дом, где у каждого жильца своя история любви. У консьержки — ещё и два незарегистрированных кота.';
const draftKey = 'lanaSite.houseDraft';
const emptyHouseNote = () => ({id:'',title:'',text:'',status:'draft',publishAt:null,updatedAt:null});
const emptyHouseSettings = () => ({visible:false,announcement:'',updatedAt:null});
const freshHouse = () => ({note:null,notes:[],settings:null,announcement:'',settingsDirty:false,noteDirty:false,loading:false,ready:false,busy:false,feedback:''});
S.house = freshHouse();
function readHouseDraft() {
  if (trial) return {};
  try { return JSON.parse(localStorage.getItem(draftKey) || '{}'); } catch { return {}; }
}
function houseMessage(error) {
  if (/permission-denied/.test(error?.code || '')) return 'Не удалось получить доступ к запискам. Проверьте правила Firebase или повторите вход.';
  if (/conflict|changed|stale/.test(error?.code || error?.message || '')) return 'Эту запись изменили на другом устройстве. Ваш текст остался в полях. Скопируйте его, затем загрузите свежую версию.';
  return 'Не получилось сохранить или загрузить данные. Проверьте связь и попробуйте ещё раз.';
}
async function refreshHouse(force = false) {
  const h = S.house;
  if (h.loading || h.busy || (!force && (h.noteDirty || h.settingsDirty))) return;
  h.loading = true;
  if (S.tab === 'house' && S.phase === 'ready') renderEditor();
  try {
    const ep = S.store.episodes?.read().catch(()=>({error:true}));
    const chapters = !trial && S.store.chapters ? S.store.chapters.list().then(rows=>({rows})).catch(()=>({error:true})) : null;
    const [settings,notes] = S.store.house ? await Promise.all([S.store.house.getSettings(),S.store.house.listNotes()]) : [h.settings || emptyHouseSettings(),h.notes];
    h.episode = await ep; h.episodeFeedback='';
    h.chapterState = await chapters; h.chapterFeedback='';
    h.epCover=matches(h.episode?.data)?await banner(h.episode.data).catch(()=>null):null;
    if (S.house !== h) return;
    h.settings = settings; h.announcement = settings.announcement; h.notes = notes; h.ready = true;
    const prior = h.note?.id && notes.find(n => n.id === h.note.id);
    const local = readHouseDraft();
    h.note = prior ? {...prior} : h.note?.id ? emptyHouseNote() : h.note || {...emptyHouseNote(),title:local.title || '',text:local.text || ''};
    h.noteDirty = false; h.settingsDirty = false; h.feedback = '';
  } catch (e) { if (S.house === h) h.feedback = houseMessage(e); }
  finally { if (S.house === h) { h.loading = false; if (S.tab === 'house' && S.phase === 'ready') { renderEditor(); preview(); } } }
}
const houseBelongs = b => String(b.series || '').trim().toLowerCase() === 'высотка';
const houseOrder = () => S.content.books.filter(houseBelongs).sort((a,b) => (Number(a.seriesNo) || 999)-(Number(b.seriesNo) || 999));
const assignHouseOrder = books => books.forEach((b,i) => { b.seriesNo = String(i+1); });
function houseTab() {
  const h = S.house, d = h.note || emptyHouseNote(), books = houseOrder();
  const disabled = h.busy || h.loading ? ' disabled' : '';
  const visible = h.settings?.visible === true;
  const rich = d.text.startsWith(NOTE_RICH_PREFIX);
  const legacy = !trial && !d.id && (readHouseDraft().title || readHouseDraft().text);
  const stateLabel = n => n.status === 'published' || (n.status === 'scheduled' && Date.parse(n.publishAt) <= Date.now()) ? 'Опубликована' : n.status === 'scheduled' ? 'Запланирована' : 'Черновик';
  const bookRows = books.map((b,i) => `<li><strong>${esc(plain(b.title))}</strong>${b.hidden ? '<small>Скрыта</small>' : ''}<div class="house-rail-actions">
    <button type="button" class="quiet" data-act="houseBookMove" data-id="${esc(b.id)}" data-step="-1" aria-label="Выше: ${esc(plain(b.title))}"${i===0?' disabled':''}>↑</button>
    <button type="button" class="quiet" data-act="houseBookMove" data-id="${esc(b.id)}" data-step="1" aria-label="Ниже: ${esc(plain(b.title))}"${i===books.length-1?' disabled':''}>↓</button>
    <button type="button" class="quiet" data-act="edit" data-id="${esc(b.id)}" data-field="cover">Книга и обложка</button>
    <button type="button" class="quiet" data-act="houseBookRemove" data-id="${esc(b.id)}">Убрать из цикла</button></div></li>`).join('');
  const choices = S.content.books.filter(b=>!houseBelongs(b)).map(b=>`<option value="${esc(b.id)}">${esc(plain(b.title))}</option>`).join('');
  return `<h3 class="sub">Управление «Высоткой»</h3>
  <div class="list house-manage">
    <fieldset><legend>Видимость</legend>
      <p class="note">${!h.ready ? (h.loading ? 'Проверяем видимость…' : 'Видимость не удалось проверить.') : visible ? 'Раздел открыт для читательниц.' : 'Раздел скрыт от читательниц. Предпросмотр доступен справа.'}</p>
      <div class="links"><button type="button" class="btn ${visible?'line':''}" data-act="houseVisibility"${disabled || (!h.ready?' disabled':'')}>${visible?'Скрыть раздел':'Открыть раздел'}</button></div>
    </fieldset>
    ${trial?'':episodeControls(h)}
    ${trial?'':chapterControls(h,!!S.store.chapters)}
    <fieldset><legend>Анонс</legend>
      <label class="f"><span>Текст на главной и в «Высотке»</span><textarea data-house-ann rows="3" maxlength="1600"${disabled}>${esc(h.announcement)}</textarea></label>
      <p class="note">Пустое поле оставляет исходный текст. Пока раздел скрыт, сохранённый анонс виден только вам.</p>
      <button type="button" class="btn line" data-act="houseAnnouncement"${disabled || (!h.ready?' disabled':'')}>Сохранить анонс</button>
    </fieldset>
    <fieldset><legend>Книги и порядок окон</legend>
      ${bookRows?`<ol class="house-rail">${bookRows}</ol>`:`<p class="note">В каталоге пока нет книг цикла. ${h.epCover?'Для первого окна используется начало из эпизода.':'В предпросмотре видны демонстрационные окна.'}</p>`}
      <div class="house-rail-actions"><label class="f"><span>Добавить из каталога</span><select id="house-book-choice"><option value="">Выберите книгу</option>${choices}</select></label><button type="button" class="btn line" data-act="houseBookAdd"${choices?'':' disabled'}>Добавить</button></div>
    </fieldset>
    <fieldset><legend>Записки</legend>
      <p class="note">Черновики общие с Мастерской. Публикация, таймер и рассылка настраиваются там.</p>
      <div class="house-rail-actions"><label class="f"><span>Открыть записку</span><select data-house-select${disabled}><option value=""${!d.id?' selected':''}>Новый черновик</option>${h.notes.map(n=>`<option value="${esc(n.id)}"${d.id===n.id?' selected':''}>${esc(n.title || 'Без названия')} · ${stateLabel(n)}</option>`).join('')}</select></label></div>
      ${legacy?'<p class="note">Подставила прежний черновик из браузера. Сохраните, чтобы он появился в Мастерской.</p>':''}
      ${rich?`<div class="hn-body"><h4>${esc(d.title || 'Без названия')}</h4>${renderNoteBody(d.text,{editor:true})}</div><p class="note">Править оформление, картинки и видео: Мастерская → Сайт → Записки.</p><a class="btn line" href="https://erichthoxx-sketch.github.io/mine/workshop/" target="_blank" rel="noopener">Открыть Мастерскую ↗</a>`: `      <label class="f"><span>Название</span><input data-note="title" maxlength="160" value="${esc(d.title)}"${disabled || (d.status!=='draft'?' disabled':'')}></label>
      <label class="f"><span>Текст</span><textarea data-note="text" rows="5" maxlength="50000"${disabled || (d.status!=='draft'?' disabled':'')}>${esc(d.text)}</textarea></label>
      <div class="links"><button type="button" class="btn line" data-act="houseDraftSave"${disabled || (!h.ready || d.status!=='draft'?' disabled':'')}>Сохранить черновик</button><button type="button" class="quiet" data-act="houseRefresh"${disabled}>Обновить из Мастерской</button></div>`}
    </fieldset>
    <small id="draft-state" role="status">${esc(h.feedback || (h.noteDirty || h.settingsDirty ? 'Есть несохранённые изменения' : ''))}</small>
  </div>`;
}
async function saveHouseSettings(openToggle) {
  const h = S.house;
  if (!h.ready || h.busy || h.loading) return false;
  const visible = openToggle ? h.settings.visible !== true : h.settings.visible === true;
  if (openToggle && !confirm(visible ? 'Открыть «Высотку» читательницам? Станут видны анонс, открытые книги цикла и опубликованные записки. Черновики останутся закрытыми.' : 'Скрыть «Высотку» вместе с игрой? Книги и записки останутся в админке.')) return false;
  h.busy = true; h.feedback = ''; renderEditor();
  try {
    const input = {visible,announcement:openToggle ? h.settings.announcement : h.announcement.trim()};
    h.settings = S.store.house ? await S.store.house.saveSettings(input,{expectedUpdatedAt:h.settings.updatedAt}) : {...input,updatedAt:null};
    if (!visible && S.store.episodes) {
      if(S.store.local)await S.store.episodes.toggle(false);
      h.episode=await S.store.episodes.read().catch(()=>({error:true}));
      h.episodeFeedback='';
    }
    if (!openToggle || !h.settingsDirty) h.announcement = h.settings.announcement;
    if (!openToggle) h.settingsDirty = false;
    h.feedback = trial ? 'Изменено только в пробном режиме' : openToggle ? (visible?'Раздел открыт':'Раздел скрыт') : 'Анонс сохранён';
  } catch (e) { h.feedback = houseMessage(e); }
  finally { h.busy = false; if (S.house===h && S.tab==='house') { renderEditor(); preview(); } }
  return false;
}
async function saveHouseDraft() {
  const h = S.house, d = h.note || emptyHouseNote();
  if (!h.ready || h.busy || h.loading || d.status !== 'draft' || d.text.startsWith(NOTE_RICH_PREFIX)) return false;
  if (!d.title.trim() && !d.text.trim()) { h.feedback = 'Впишите название или текст записки.'; renderEditor(); return false; }
  h.busy = true; h.feedback = ''; renderEditor();
  try {
    const input = {...d,id:d.id || newId('note'),title:d.title.trim(),status:'draft',publishAt:null};
    const saved = S.store.house ? await S.store.house.saveNote(input,{expectedUpdatedAt:d.updatedAt}) : input;
    h.note = {...saved}; h.notes = [saved,...h.notes.filter(n=>n.id!==saved.id)]; h.noteDirty = false;
    if (!trial && !d.id && S.store.house && !S.store.local) try { localStorage.removeItem(draftKey); } catch {}
    h.feedback = trial ? 'Сохранено только в пробной вкладке' : S.store.local?'Сохранено в пробном режиме':'Черновик сохранён в Мастерской и админке';
  } catch (e) { h.feedback = houseMessage(e); }
  finally { h.busy = false; if (S.house===h && S.tab==='house') { renderEditor(); preview(); } }
  return false;
}

function filterBooks() {
  const term = document.getElementById('search-books')?.value.trim().toLowerCase() || '';
  const filter = document.getElementById('filter-books')?.value || '';
  let total = 0;
  document.querySelectorAll('#catalog .row').forEach((row, i) => {
    const b = S.content.books[i];
    row.hidden = ![plain(b.title), b.series, b.genre].join(' ').toLowerCase().includes(term) ||
      !({ all:true, hidden:b.hidden, visible:!b.hidden, writing:b.status === 'writing',
        missing:!bookLinks(b).length, fragment:!fragBlocks(b.frag).length }[filter]);
    if (!row.hidden) total++;
  });
  const info = document.getElementById('book-count');
  if (info) info.textContent = total ? `Показано ${total} из ${S.content.books.length}` : 'Ничего не найдено. Измените поиск или фильтр.';
}
function toolbar() {
  const mode = S.mode || 'home';
  const pages = [['home','Главная'],['house-home','Главная с анонсом «Высотки»'],['book','Книга'],['reader','Читалка'],['house','Высотка'],['shelf','Кабинет']];
  document.querySelector('.pv-bar').innerHTML = `<select id="view-page" aria-label="Страница предпросмотра">${pages.map(([k,n]) =>
    `<option value="${k}" ${k === mode ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div>${[['phone','Телефон'],['wide','Широко']].map(([k,n]) => `<button data-act="size" data-size="${k}" aria-pressed="${S.size === k}">${n}</button>`).join('')}</div>`;
  document.querySelector('.pv').classList.toggle('phone', S.size === 'phone');
}
function choosePage(mode) {
  if (mode === 'book' || mode === 'reader') {
    const ok = (b) => mode === 'book' || fragBlocks(b.frag).length;
    const b = S.tab === 'books' && S.open ? S.content.books.find((x) => x.id === S.open && ok(x)) :
      S.content.books.find((x) => !x.hidden && ok(x));
    if (!b) { toast('Сначала добавьте книгу и фрагмент'); toolbar(); return; }
    S.pvBook = b.id;
  } else S.pvBook = '';
  S.mode = mode; toolbar(); preview();
}

function booksTab() {
  const bs = S.content.books;
  return `<div class="filters"><input type="search" id="search-books" aria-label="Поиск книг" placeholder="Книга, цикл, жанр">
    <select id="filter-books" aria-label="Фильтр книг"><option value="all">Все книги</option><option value="visible">На сайте</option><option value="hidden">Скрытые</option><option value="writing">В работе</option><option value="fragment">Без фрагмента</option><option value="missing">Без площадок</option></select></div>
    <div class="stock"><small id="book-count"></small><button class="quiet" data-act="addBook">＋ Книга</button></div>
    <div id="catalog" class="list">${bs.map((b, i) => row({
      id: b.id, scope: 'book', i, n: bs.length, title: plain(b.title) || 'Без названия', sum: bookSum(b), off: b.hidden, thumb: thumb(b),
      body: () => bookForm(b),
    })).join('')}</div>
    <button class="add" data-act="addBook">+ Новая книга</button>
    <h3 class="sub">Порядок на странице книги</h3>
    <p class="note">Для всех книг сразу. Сверху всегда обложка с кнопками «Читать» и аннотацией, дальше — эти разделы. Стрелки — порядок, глаз — скрыть. Пустые разделы на сайте не показываются сами.</p>
    ${bookSecList()}
    <h3 class="sub">Конец фрагмента</h3>
    <p class="note">Под ознакомительным фрагментом в читалке. Вместо {площадка} встанет первая площадка книги из «Где читать» — Литнет, Литрес или любая другая. Когда у книги статус «Завершена», сам показывается второй текст.</p>
    ${field('site', S.content, { k: 'rdTitle', label: 'Заголовок', hint: '*Слово в звёздочках* — с выделением' })}
    ${field('site', S.content, { k: 'rdWriting', label: 'Пока пишу', type: 'area' })}
    ${field('site', S.content, { k: 'rdDone', label: 'Когда книга завершена', type: 'area' })}`;
}
// разделы страницы книги: стрелки и глаз — как у блоков главной
function bookSecList() {
  const order = bookOrder(S.content), hide = new Set(S.content.bookHide || []), name = Object.fromEntries(BOOK_SECTIONS);
  return `<div class="list">${order.map((k, i) => `<div class="row${hide.has(k) ? ' off' : ''}"><div class="row-h">
      <span class="row-main"><b>${esc(name[k])}</b></span>
      <button class="ico" data-act="bsMove" data-k="${k}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Выше" title="Выше">${ic('up')}</button>
      <button class="ico" data-act="bsMove" data-k="${k}" data-d="1" ${i === order.length - 1 ? 'disabled' : ''} aria-label="Ниже" title="Ниже">${ic('down')}</button>
      <button class="ico" data-act="bsHide" data-k="${k}" aria-label="${hide.has(k) ? 'Показать' : 'Скрыть'}" title="${hide.has(k) ? 'Скрыто — показать' : 'Скрыть со страниц книг'}">${ic(hide.has(k) ? 'eyeOff' : 'eye')}</button>
    </div></div>`).join('')}</div>`;
}

const bookSum = (b) => [b.series ? `${b.series}${b.seriesNo ? ` · ${b.seriesNo}` : ''}` : '', STATUS[b.status] || ''].filter(Boolean).join(' · ');

// Форма книги — по группам; рядом стоящие короткие поля — в одну строку
function bookForm(b) {
  const pageUrl = new URL(`../?kniga=${encodeURIComponent(normalize(S.content).books.find((x) => x.id === b.id)?.url || b.id)}`, location.href).href;
  const rows = { seriesNo: 'series', total: 'done', al: 'done', age: 'done' };
  const quick = `<div class="shortcuts"><button data-act="view" data-mode="book">Обложка</button>
    <button data-act="view" data-mode="reader">Читалка</button>${b.hidden ? `<button data-act="hide" data-s="book" data-id="${esc(b.id)}">Показать на сайте</button>` : `<a class="quiet" href="${esc(pageUrl)}" target="_blank" rel="noopener">Открыть ↗</a>`}</div>`;
  return quick + (b.hidden ? '<p class="note">Книга скрыта с витрины. Не храните в полях сайта закрытые рукописи.</p>' : '') + BOOK_GROUPS.map((g, index) => {
    const out = [];
    for (const f of g.fields) {
      if (rows[f.k]) continue;
      if (PLATFORMS.some(([key]) => key === f.k)) {
        const key = 'show_' + f.k;
        const enabled = b[key] ?? !!b[f.k];
        out.push(`<div class="vendor">${field('book', { ...b, [key]:enabled }, { k:key, type:'toggle', label:'Показывать · ' + f.label })}${field('book', b, { ...f, label:'Ссылка · ' + f.label })}</div>`);
        continue;
      }
      const mates = g.fields.filter((x) => rows[x.k] === f.k);
      out.push(mates.length ? `<div class="${mates.length > 1 ? 'four' : 'two'}">${[f, ...mates].map((x) => field('book', b, x)).join('')}</div>` : field('book', b, f));
    }
    if (g.name === 'Страница книги') out.push(field('book', b, { k:'afterLink', type:'url', label:'После финала', hint:'Ссылка на бонус в разделе «Прочла» авторизованной читательницы' }));
    return `<details class="group" ${index === 0 ? 'open' : ''}><summary>${g.name}</summary><div class="list">${out.join('')}</div></details>`;
  }).join('');
}

function lookTab() {
  const c = S.content;
  const cur = colors(c);
  return `<h3 class="sub">Цвет сайта</h3>
    <p class="note">Палитра меняет кнопки, акцент и подложки. В тёмной теме акцент становится светлее. Изменения сохраняются сразу.</p>
    <div class="tones">${TONES.map(([id,n,dark,light,soft]) => `<button data-act="tone" data-id="${id}" aria-pressed="${tone(c)[0]===id}">
      <span style="background:${soft}"><i style="background:${dark}"></i><i style="background:${light}"></i></span>${n}</button>`).join('')}</div>
    <h3 class="sub">Фон обложек</h3><p class="note">Для фона обложек можно оставить текущие оттенки или выбрать свои.</p>
    <div class="pal">${PALETTES.map((p) => `<button data-act="pal" data-p="${p.id}" aria-pressed="${c.palette === p.id}"><span class="sw" style="background:linear-gradient(135deg,${p.a1} 50%,${p.a2} 50%)"></span>${p.name}</button>`).join('')}</div>
    <div class="custom">
      <span class="muted">Свои цвета</span>
      <label><input type="color" id="c-a1" data-s="site" data-k="a1" value="${cur.a1}" aria-label="Первый цвет"></label>
      <label><input type="color" id="c-a2" data-s="site" data-k="a2" value="${cur.a2}" aria-label="Второй цвет"></label>
      ${c.palette === 'custom' ? '<span class="muted">выбраны</span>' : ''}
    </div>
    <h3 class="sub">Шапка и подвал</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'name', label: 'Имя автора', hint: 'В шапке и внизу сайта' })}
      ${field('site', c, { k: 'headUrl', label: 'Ссылка на Telegram-канал', type: 'url', hint: 'В меню — значок-самолётик' })}
      ${field('site', c, { k: 'foot', label: 'Ссылки внизу', type: 'area', hint: 'Каждая с новой строки: Telegram — https://t.me/…  Без ссылки строка не показывается.' })}
    </div>`;
}

// Розыгрыш по пятницам: включить, промокоды, провести одной кнопкой, участницы и история
function rafTab() {
  const c = S.content, R = S.raf, fri = raffleFriday(todayIso());
  const top = `<p class="note">По пятницам по московскому времени можно вручить один промокод Литнета. Выбор случайный, только среди заявок на доступные книги. После выигрыша участница пропускает четыре недели. Подарок появится у неё в кабинете.</p>
    ${!c.cabOn ? '<button class="quiet" data-act="tab" data-t="cab">Включите вход в кабинет →</button>' : ''}
    ${field('site', c, { k: 'raffleOn', label: 'Пятничный подарок на сайте включён', type: 'toggle' })}
    <p class="note">Читательницы увидят подарок, только когда он включён и ниже вставлены промокоды. Кончились промокоды — подарок сам прячется.</p>`;
  if (!R) return top + '<p class="note">Загружаю…</p>';
  if (R.err === 'rules') return top + `<p class="note">Чтобы пятничный подарок заработал, один раз обновите правила Firebase: «Скопировать правила» → Firebase → «Правила» → вставить → «Опубликовать».</p>
    <div class="links"><button class="btn line" data-act="copyRules">Скопировать правила</button><a class="quiet" href="https://console.firebase.google.com/project/dohody-6d6dd/firestore/rules" target="_blank" rel="noopener">Открыть Firebase</a><button class="quiet" data-act="reRaf">Готово, проверить</button></div><pre id="rules-text" hidden>${esc(RULES)}</pre>`;
  if (R.err) return top + '<p class="note">Не получилось загрузить пятничный подарок — проверьте интернет. <button class="quiet" data-act="reRaf">Ещё раз</button></p>';
  const list = rafBooks(), title = (id) => plain(S.content.books.find((b) => b.id === id)?.title || '');
  const want = R.entries.filter((e) => e.book), left = list.reduce((n, b) => n + (R.codes[b.id] || []).length, 0);
  const done = c.raffleLast === fri || R.wins.some((w) => w.week === fri), w = S.drawn;
  return top + `
    <h3 class="sub">Пятница ${dmy(fri)}</h3>
    <p class="note">Ждут подарка: ${want.length} · промокодов в запасе: ${left}${done ? ' · на этой неделе подарок уже вручён' : ''}</p>
    <div class="links"><button class="btn" data-act="draw" ${done || !c.cabOn || !c.raffleOn || fri !== todayIso() ? 'disabled' : ''}>${done ? 'Подарок вручён' : fri === todayIso() ? 'Выбрать, кому подарок' : 'Выбор доступен в пятницу'}</button>
      <button class="quiet" data-act="reRaf">Обновить заявки</button></div>
    ${!list.length ? '<p class="note">Для розыгрыша нужна открытая книга со ссылкой на Литнет.</p>' : ''}
    ${w ? `<div class="raf-win"><b>${esc(w.name || 'Без имени')}</b> · ${esc(w.email)}<br>«${esc(w.bookTitle)}» · промокод <b>${esc(w.code)}</b>
      <p class="note" style="margin:6px 0 0">Промокод уже в её кабинете. Можно и написать ей: <button class="quiet" data-act="copyText" data-v="${esc(w.email)}">Скопировать почту</button></p></div>` : ''}
    <h3 class="sub">Промокоды</h3>
    <p class="note">Литнет → книга → «Промокоды» → «Сгенерировать», затем вставьте сюда, каждый с новой строки. Промокоды видите только вы. Следите за сроком «Действителен до».</p>
    <div class="list" style="gap:16px">${list.map((b) => { const n = (R.codes[b.id] || []).length, k = want.filter((e) => e.book === b.id).length;
      return `<label class="f"><span>«${esc(plain(b.title))}»</span><textarea data-codes="${esc(b.id)}" rows="1" placeholder="Промокоды — каждый с новой строки">${esc((R.codes[b.id] || []).join('\n'))}</textarea><small>в запасе: ${n} · мечтают о ней: ${k}</small></label>`; }).join('')}</div>
    <h3 class="sub">Чего хотят · ${want.length}</h3>
    ${want.length ? `<div class="subs">${want.map((e) => `<div class="sub-r"><span>${esc(e.name ? e.name + ' · ' : '')}${esc(e.email)}</span><small>«${esc(title(e.book))}»</small></div>`).join('')}</div>` : '<p class="note">Пока никто не отметил книгу.</p>'}
    ${R.wins.length ? `<h3 class="sub">Кому подарено</h3><div class="subs">${R.wins.slice(0, 100).map((x) => `<div class="sub-r"><span>${esc(x.name ? x.name + ' · ' : '')}${esc(x.email)}</span><small>${dmy(x.week || x.at)} · «${esc(x.bookTitle)}» · ${esc(x.code)}</small></div>`).join('')}</div>` : ''}
    <h3 class="sub">Тексты</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'rafTitle', label: 'Заголовок в кабинете' })}
      ${field('site', c, { k: 'rafText', label: 'Как это работает', type: 'area' })}
      ${field('site', c, { k: 'rafPerk', label: 'Строка в «Что даёт кабинет»', hint: 'Видна в окне входа, пока пятничный подарок включён' })}
      ${field('site', c, { k: 'rafWin', label: 'Надпись на подарочной карточке', hint: 'Дальше само: название книги и промокод' })}
      ${field('site', c, { k: 'rafHow', label: 'Как активировать', type: 'area' })}
      ${field('site', c, { k: 'rafRules', label: 'Как выбирается подарок', type: 'area', hint: 'Мелким текстом под обложками' })}
    </div>`;
}

// Личный кабинет читателя: все тексты окна входа и кабинета
function cabTab() {
  const c = S.content;
  const proto = new URL('../?kabinet', location.href).href;
  return `${field('site', c, { k:'localShelf', label:'Кабинет без регистрации', type:'toggle' })}
    <p class="note">Дверца в шапке открывает закладки, продолжение чтения и записки в этом браузере.</p>
    ${field('site', c, { k:'cabOn', label:'Разрешить вход в личный кабинет', type:'toggle' })}
    <p class="note">Аккаунт добавляет полку, бонусы и участие в розыгрыше. Письма — только по желанию. <a href="${proto}" target="_blank" rel="noopener">Открыть кабинет ↗</a></p>
    <h3 class="sub">Окно входа</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'cabTitle', label: 'Заголовок' })}
      ${field('site', c, { k: 'cabText', label: 'Текст под заголовком', type: 'area' })}
      <div class="two">${field('site', c, { k: 'cabBtnNew', label: 'Кнопка для новых' })}${field('site', c, { k: 'cabBtnIn', label: 'Кнопка входа' })}</div>
      ${field('site', c, { k: 'cabPerks', label: 'Что даёт кабинет', type: 'area', hint: 'Каждый пункт с новой строки. До « — » — жирным, после — обычным' })}
    </div>
    <h3 class="sub">Кабинет: шапка и статус</h3>
    <div class="list" style="gap:16px">
      <div class="two">${field('site', c, { k: 'cabLabel', label: 'Надпись над заголовком' })}${field('site', c, { k: 'cabOut', label: 'Ссылка «Выйти»' })}</div>
      ${field('site', c, { k: 'cabIntro', label: 'Заголовок, пока читатель не вошёл' })}
      ${field('site', c, { k: 'cabHello', label: 'Приветствие после входа' })}
      <div class="two">${field('site', c, { k: 'cabLevelLabel', label: 'Подпись статуса' })}${field('site', c, { k: 'cabNextLabel', label: 'Подпись следующего шага' })}</div>
      ${field('site', c, { k: 'cabLevels', label: 'Статусы — по порядку', type: 'area', hint: 'Четыре строки: от новенькой до самого близкого круга' })}
      ${field('site', c, { k: 'cabSteps', label: 'Шаги пути читателя — по порядку', type: 'area', hint: 'Пять строк: создала кабинет · скачала подарок · добавила старт в календарь · отметила книгу «Читаю» · отметила прочитанную. Меняется только название шага' })}
      ${field('site', c, { k: 'cabAllDone', label: 'Когда все шаги пройдены' })}
      <div class="two">${field('site', c, { k: 'cabStatSeries', label: 'Цифра: книги цикла' })}${field('site', c, { k: 'cabStatShelf', label: 'Цифра: книги на полке' })}</div>
      ${field('site', c, { k: 'cabStatSoon', label: 'Цифра: дни до старта' })}
    </div>
    <h3 class="sub">Кабинет: разделы</h3>
    <div class="list" style="gap:16px">
      <div class="two">${field('site', c, { k: 'cabGift', label: 'Раздел с подарком', hint: 'Появляется, когда во вкладке «Общее» есть ссылка на подарок' })}${field('site', c, { k: 'cabDownload', label: 'Кнопка «Скачать»' })}</div>
      <div class="two">${field('site', c, { k: 'cabSoon', label: 'Раздел о старте подписки' })}${field('site', c, { k: 'cabStartLine', label: 'Строка с датой старта' })}</div>
      <div class="two">${field('site', c, { k: 'cabPriceLine', label: 'Строка с ценой' })}${field('site', c, { k: 'cabCal', label: 'Подпись «в календарь»' })}</div>
      ${field('site', c, { k: 'cabShelf', label: 'Раздел полки' })}
      ${field('site', c, { k: 'cabEmptyReading', label: 'Полка «Читаю» пустая', type: 'area' })}
      ${field('site', c, { k: 'cabEmptyDone', label: 'Полка «Прочла» пустая', type: 'area' })}
      ${field('site', c, { k: 'cabEmptyWant', label: 'Полка «Хочу» пустая', type: 'area' })}
      ${field('site', c, { k: 'cabBonus', label: 'Раздел бонусов' })}
      ${field('site', c, { k: 'cabBonusItems', label: 'Материалы для своих', type: 'area', hint: 'Каждый с новой строки: название — ссылка (бонусная сцена, обложка до премьеры, отрывок). Пусто — раздела в кабинете нет' })}
    </div>
    <h3 class="sub">Страница книги</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'cabRemind', label: 'Подпись у старта подписки', hint: 'Дата старта и цены — у самой книги: «Книги» → книга → «Старт подписки»' })}
    </div>`;
}

// Подписка: форма внизу сайта (в том порядке, как её видит читательница), подарок по желанию, подписчицы, политика
function subTab() {
  const c = S.content;
  return `<p class="note">Форма внизу каждой страницы сайта — так её видит читательница в окне сайта.</p>
    ${field('site', c, { k: 'subOn', label: 'Показывать форму подписки', type: 'toggle' })}
    <h3 class="sub">Что написано</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'subTitle', label: 'Строка над заголовком' })}
      ${c.giftName ? '' : field('site', c, { k: 'subHead', label: 'Заголовок', hint: '*Звёздочки* — акцент' })}
      ${field('site', c, { k: 'subText', label: 'Текст', type: 'area' })}
      ${field('site', c, { k: 'subBtn', label: 'Кнопка' })}
      ${field('site', c, { k: 'consent', label: 'Галочка согласия', type: 'area' })}
      ${field('site', c, { k: 'subDone', label: 'После подписки', type: 'area' })}
      ${c.mailUrl ? field('site', c, { k: 'subWait', label: 'Пока ждём подтверждения из письма', type: 'area' }) : ''}
    </div>
    <h3 class="sub">Окно подписки</h3>
    <p class="note">Форма появляется один раз за визит. После закрытия она скрыта две недели. В читалке и записках остаётся только подписка внизу страницы.</p>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'popOn', label: 'Показывать окно подписки', type: 'toggle' })}
      ${field('site', c, { k: 'popDelay', label: 'Через сколько секунд на сайте', type: 'num', hint: 'Лучше 30–60. Не меньше 15' })}
      ${field('site', c, { k: 'popHead', label: 'Заголовок окна', hint: 'Пусто — как в форме выше. *Звёздочки* — акцент' })}
      ${field('site', c, { k: 'popText', label: 'Текст окна', type: 'area', hint: 'Пусто — как в форме выше' })}
    </div>
    <h3 class="sub">Подарок за подписку</h3>
    <p class="note">По желанию. Пока названия нет — форма с вашим заголовком. Появится книга (например, мини-роман) — впишите название и ссылку на файл: заголовок станет «„Название“ в подарок», а кнопка «Скачать» откроется сразу после подписки.</p>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'giftName', label: 'Название книги-подарка' })}
      ${field('site', c, { k: 'giftUrl', label: 'Ссылка на файл', type: 'url', hint: 'Google Диск, Яндекс Диск…' })}
    </div>
    ${c.mailUrl ? `<h3 class="sub">Подписчицы</h3><p class="note">Адреса хранятся в вашем сервисе писем — в Яндекс Облаке, в России. Список, рост, письма и отписки — в Мастерской → Сайт → Почта.</p><div class="links"><a class="btn line" href="${MAIL_APP}" target="_blank" rel="noopener">Открыть Почту</a></div>`
      : `<h3 class="sub">Подписчицы${S.subs ? ` · ${S.subs.length}` : ''}</h3>${subsHtml()}`}
    <h3 class="sub">Политика конфиденциальности</h3>
    ${field('site', c, { k: 'privacy', label: 'Текст страницы', type: 'area', hint: 'Отдельная страница по ссылке внизу сайта. Проверьте его под себя' })}`;
}

// Письма и подписчицы сервиса писем — в Мастерской → Сайт → Почта (там же подключение)
const MAIL_APP = 'https://erichthoxx-sketch.github.io/mine/workshop/#/site/mail';

// пример: как будет выглядеть ссылка на Литнет с меткой
function utmExample(c) {
  const b = (c.books || []).find((x) => x.litnet) || null;
  const u = withUtm(b ? b.litnet : 'https://litnet.com/ru/book/primer', b ? slugify(b.slug) || slugify(plain(b.title)) : 'kniga', c.utm ?? '');
  return `Ссылка будет такой: <span style="word-break:break-all">${esc(u)}</span>`;
}

// Ещё: статистика, нейросеть, копия сайта, вход
function moreTab() {
  const c = S.content;
  const site = new URL('../', location.href).href;
  return `<h3 class="sub">Статистика</h3>
    <div class="list" style="gap:16px">
      ${field('site', c, { k: 'metrika', label: 'Счётчик Яндекс Метрики', hint: 'Посещения, нажатия «Читать», подписки — в «Директе» → Читатели → Сайт. Пусто — без статистики' })}
      ${field('site', c, { k: 'utm', label: 'Метка для ссылок на площадки', type: 'area', hint: `Добавляется ко всем ссылкам с сайта на Литнет и другие площадки. Впишите метку (utm_source=…&utm_medium=…) или вставьте целую ссылку с меткой — возьмётся только метка. Пусто — без метки.${c.utmAt ? ' Меняли ' + c.utmAt.split('-').reverse().join('.') + '.' : ''}` })}
      <div class="note" id="utm-ex">${utmExample(c)}</div>
    </div>
    <h3 class="sub">Нейросеть</h3>
    <p class="note">Скопируйте сайт для любой нейросети (Claude, ChatGPT…), попросите поправить тексты и вставьте её ответ сюда — сайт обновится. До вставки можно вернуть как было.</p>
    <div class="links"><button class="btn line" data-act="copyAI">Скопировать для нейросети</button><button class="quiet" data-act="pasting">Вставить ответ</button></div>
    ${S.pasting ? `<div style="display:grid;gap:10px;margin-top:14px"><textarea class="paste" id="ai-answer" placeholder="Вставьте сюда ответ нейросети целиком"></textarea><div class="links"><button class="btn" data-act="applyAI">Применить</button><button class="quiet" data-act="pasting">Отмена</button></div></div>` : ''}
    <h3 class="sub">Копия сайта</h3>
    <p class="note">Всё содержимое и картинки одним файлом — на всякий случай.</p>
    <div class="links"><button class="quiet" data-act="backup">Скачать копию</button><label class="quiet file">Восстановить из копии<input type="file" accept=".json,application/json" data-act-file="restore"></label></div>
    <h3 class="sub">Вход</h3>
    <p class="note">${esc(S.user?.email || '')}</p>
    <div class="links"><a class="quiet" href="${esc(site)}" target="_blank" rel="noopener">Открыть сайт</a><button class="quiet" data-act="out">Выйти</button></div>`;
}

function subsHtml() {
  if (S.subs === null) return '<p class="note">Загружаю…</p>';
  if (S.subsErr === 'rules') return `<p class="note">Чтобы видеть адреса, Firebase нужно обновлённое правило (один раз, как в первый раз): «Скопировать правила» → Firebase → Firestore → «Правила» → вставить → «Опубликовать».</p>
    <div class="links"><button class="btn line" data-act="copyRules">Скопировать правила</button><a class="quiet" href="https://console.firebase.google.com/project/dohody-6d6dd/firestore/rules" target="_blank" rel="noopener">Открыть Firebase</a><button class="quiet" data-act="reSubs">Готово, проверить</button></div><pre id="rules-text" hidden>${esc(RULES)}</pre>`;
  if (S.subsErr) return '<p class="note">Не получилось загрузить адреса — проверьте интернет. <button class="quiet" data-act="reSubs">Ещё раз</button></p>';
  if (!S.subs.length) return '<p class="note">Пока никого. Первые адреса появятся здесь сами.</p>';
  return `<div class="links" style="margin-bottom:12px"><button class="btn line" data-act="copySubs">Скопировать все адреса</button><button class="quiet" data-act="csvSubs">Скачать таблицу</button></div>
    <div class="subs">${S.subs.slice(0, 200).map((x) => `<div class="sub-r"><span>${x.name ? `${esc(x.name)} · ` : ''}${esc(x.email)}</span><small>${esc(String(x.at || '').slice(0, 10).split('-').reverse().join('.'))}${x.src === 'kabinet' ? ' · кабинет' : x.src && x.src !== 'glavnaya' ? ' · со страницы книги' : ''}</small><button class="ico" data-act="delSub" data-id="${esc(x.id)}" aria-label="Удалить адрес" title="Удалить">${ic('trash')}</button></div>`).join('')}</div>
    ${S.subs.some((x) => x.name) ? '' : `<p class="note" style="margin-top:12px">Чтобы рядом с почтой было видно имя читательницы, один раз обновите правила Firebase: «Скопировать правила» → Firebase → «Правила» → вставить → «Опубликовать». Дальше всё само.</p>
    <div class="links"><button class="quiet" data-act="copyRules">Скопировать правила</button><a class="quiet" href="https://console.firebase.google.com/project/dohody-6d6dd/firestore/rules" target="_blank" rel="noopener">Открыть Firebase</a></div><pre id="rules-text" hidden>${esc(RULES)}</pre>`}`;
}

// ---------- поля ----------
function field(scope, obj, f) {
  const id = `f-${obj.id || 'site'}-${f.k}`;
  const v = obj[f.k] ?? '';
  const at = `id="${id}" data-s="${scope}" data-id="${obj.id || ''}" data-k="${f.k}"`;
  const hint = f.hint ? `<small>${esc(f.hint)}</small>` : '';
  const books = S.content.books;
  switch (f.type) {
    case 'area': return `<label class="f"><span>${f.label}</span><textarea ${at} rows="1">${esc(v)}</textarea>${hint}</label>`;
    case 'book': return `<label class="f"><span>${f.label}</span><select ${at}><option value="">${f.auto ? `Та, что пишу сейчас${writingBook(books.filter((b) => !b.hidden)) ? ` (${esc(plain(writingBook(books.filter((b) => !b.hidden)).title))})` : ''}` : '— без книги —'}</option>${books.map((b) => `<option value="${b.id}"${b.id === v ? ' selected' : ''}>${esc(plain(b.title))}</option>`).join('')}</select>${hint}</label>`;
    case 'status': return `<label class="f"><span>${f.label}</span><select ${at}>${Object.entries(STATUS).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
    case 'books': return `<div class="f"><span>${f.label}</span><div class="checks">${books.map((b) => `<label><input type="checkbox" data-s="${scope}" data-id="${obj.id}" data-k="${f.k}" data-book="${b.id}"${(v || []).includes(b.id) ? ' checked' : ''}>${esc(plain(b.title))}</label>`).join('')}</div>${hint}</div>`;
    case 'img': {
      const src = v && S.imgs[v];
      return `<div class="f"><span>${f.label}</span><div class="img-f">${src ? `<img src="${esc(src)}" alt="">` : '<span class="ph"></span>'}
        <div class="acts"><label class="btn line file">${src ? 'Заменить' : 'Загрузить'}<input type="file" accept="image/*" ${at}></label>
        ${src ? `<button class="quiet" data-act="noimg" data-s="${scope}" data-id="${obj.id || ''}" data-k="${f.k}">Убрать</button>` : ''}</div></div>${hint}</div>`;
    }
    case 'series': {
      const list = seriesList(S.content);
      return `<label class="f"><span>${f.label}</span><input ${at} list="dl-series" value="${esc(v)}" autocomplete="off"><datalist id="dl-series">${list.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>${hint}</label>`;
    }
    case 'toggle': return `<label class="tgl"><input type="checkbox" data-s="${scope}" data-id="${obj.id || ''}" data-k="${f.k}" data-toggle="1"${v !== false ? ' checked' : ''}><span>${f.label}</span></label>`;
    case 'imgs': {
      const ids = (v || []).filter((x) => S.imgs[x]);
      return `<div class="f"><span>${f.label}</span><div class="imgs">${ids.map((x, i) => `<figure><img src="${esc(S.imgs[x])}" alt=""><button class="ico" type="button" data-act="rmimg" data-s="${scope}" data-id="${obj.id}" data-k="${f.k}" data-i="${i}" aria-label="Убрать фото" title="Убрать">${ic('trash')}</button></figure>`).join('')}
        ${ids.length < 6 ? `<label class="add-img file">+ Фото<input type="file" accept="image/*" multiple ${at} data-multi="1"></label>` : ''}</div>${hint}</div>`;
    }
    case 'num': return `<label class="f"><span>${f.label}</span><input ${at} inputmode="numeric" value="${esc(v)}"></label>`;
    case 'date': return `<label class="f"><span>${f.label}</span><input ${at} type="date" value="${esc(v)}">${hint}</label>`;
    case 'url': return `<label class="f"><span>${f.label}</span><input ${at} type="url" inputmode="url" placeholder="https://" value="${esc(v)}">${hint}</label>`;
    default: return `<label class="f"><span>${f.label}</span><input ${at} value="${esc(v)}">${hint}</label>`;
  }
}

const target = (s, id) => (s === 'site' ? S.content : (s === 'block' ? S.content.blocks : S.content.books).find((x) => x.id === id));
const listOf = (s) => (s === 'block' ? S.content.blocks : S.content.books);
const grow = (el) => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };

app.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset.k || el.type === 'checkbox' || el.type === 'file') return;
  if (el.dataset.k === 'slug') el.value = el.value.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
  const o = target(el.dataset.s, el.dataset.id);
  if (!o) return;
  const num = el.getAttribute('inputmode') === 'numeric';
  if (el.dataset.s === 'book' && PLATFORMS.some(([key]) => key === el.dataset.k)) {
    const key = 'show_' + el.dataset.k;
    if (o[key] == null) o[key] = !!o[el.dataset.k];
  }
  o[el.dataset.k] = num ? (el.value.trim() === '' ? '' : Number(el.value.replace(/\D/g, '')) || 0) : el.value;
  if(el.dataset.s==='book' && o.id==='b3' && el.dataset.k==='litnet') o.litnetCleared=!el.value.trim();
  if (el.type === 'color') { S.content.palette = 'custom'; const other = el.dataset.k === 'a1' ? 'a2' : 'a1'; S.content[other] ||= colors({ ...S.content, palette: 'summer' })[other]; applyColors(); }
  if (el.tagName === 'TEXTAREA') grow(el);
  const lab = document.querySelector(`[data-lab="${el.dataset.id}"]`);
  if (lab && el.dataset.s === 'block') lab.textContent = blockSummary(o);
  if (lab && el.dataset.s === 'book') lab.textContent = bookSum(o);
  if (el.dataset.k === 'name') document.querySelector('.ed-top .logo').textContent = el.value || 'Сайт';
  if (el.dataset.k === 'utm' && el.dataset.s === 'site') { const d = new Date(); S.content.utmAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; const ex = document.getElementById('utm-ex'); if (ex) ex.innerHTML = utmExample(S.content); }
  changed();
});

// Общая очередь для быстрых правок в нескольких книгах. Запас показываем только после записи.
const pendingCodes = new Map();
app.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset.codes || !S.raf) return;
  grow(el);
  const id = el.dataset.codes, list = [...new Set(el.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))];
  S.raf.codes[id] = list;
  pendingCodes.set(id, list);
  const sm = el.parentElement.querySelector('small'); if (sm) sm.textContent = sm.textContent.replace(/в запасе: \d+/, 'в запасе: ' + list.length);
  changed();
});

app.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.type === 'checkbox' && el.dataset.toggle) {
    target(el.dataset.s, el.dataset.id)[el.dataset.k] = el.checked;
    changed();
    if (['cabOn','houseOn','raffleOn'].includes(el.dataset.k)) renderEditor(); // с кабинетом появляется вкладка «Подарок»
  } else if (el.type === 'checkbox' && el.dataset.book) {
    const o = target(el.dataset.s, el.dataset.id);
    const box = el.closest('.checks');
    const on = new Set([...box.querySelectorAll('input:checked')].map((x) => x.dataset.book));
    const kept = (o[el.dataset.k] || []).filter((id) => on.has(id));
    o[el.dataset.k] = [...kept, ...[...on].filter((id) => !kept.includes(id))];
    document.querySelector(`[data-lab="${o.id}"]`).textContent = blockSummary(o);
    changed();
  } else if (el.id === 'vn-file' && el.files[0]) {
    await changeEpisode(S,renderEditor,'file',el.files[0]);preview();
  } else if (el.type === 'file' && el.dataset.k && el.files[0]) {
    await uploadImg(el, el.files);
  } else if (el.type === 'file' && el.dataset.actFile === 'restore' && el.files[0]) {
    await restore(el.files[0]);
  } else if (el.tagName === 'SELECT' || el.type === 'color') {
    if (S.tab === 'look') renderEditor();
    else { const o = target(el.dataset.s, el.dataset.id); const lab = o && document.querySelector(`[data-lab="${o.id}"]`); if (lab) lab.textContent = el.dataset.s === 'block' ? blockSummary(o) : bookSum(o); }
  }
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.dataset.form !== 'login') return;
  const err = document.getElementById('l-err');
  err.textContent = '';
  try { await S.store.signIn(document.getElementById('l-email').value.trim(), document.getElementById('l-pw').value); } catch (x) { err.textContent = authError(x); }
});

// ---------- действия ----------
app.addEventListener('input', ({ target: el }) => {
  if (el.id === 'search-books') { S.term = el.value; filterBooks(); }
  if (el.dataset.note || el.hasAttribute('data-house-ann')) {
    const h = S.house;
    if (el.dataset.note) {
      h.note ||= emptyHouseNote();
      h.note[el.dataset.note] = el.value;
      h.noteDirty = true;
    } else { h.announcement = el.value; h.settingsDirty = true; }
    if (el.tagName === 'TEXTAREA') grow(el);
    const state = document.getElementById('draft-state');
    if (state) state.textContent = 'Есть несохранённые изменения';
    preview();
  }
});
app.addEventListener('change', ({target: el}) => {
  if (el.id === 'filter-books') { S.filter = el.value; filterBooks(); }
  if (el.id === 'view-page') choosePage(el.value);
  if (el.hasAttribute('data-house-select')) {
    const h = S.house;
    if (h.noteDirty && !confirm('Открыть другую записку без сохранения правок?')) { el.value = h.note?.id || ''; return; }
    const selected = h.notes.find(n=>n.id===el.value);
    h.note = selected ? {...selected} : emptyHouseNote();
    h.noteDirty = false; h.feedback = ''; renderEditor(); preview();
  }
});
app.addEventListener('toggle', (e) => {
  if (e.target.open) e.target.querySelectorAll('textarea').forEach(grow);
}, true);
const acts = {
  resetTrial: () => { if (trial && confirm('Сбросить пробные изменения в этой вкладке?')) location.reload(); return false; },
  size: (d) => { S.size = d.size; toolbar(); return false; },
  view: (d) => { choosePage(d.mode); if (matchMedia('(max-width:820px)').matches) { S.pv = true; return; } return false; },
  tone: (d) => { const old = S.content.tone; S.content.tone = d.id; changed(); toast('Палитра изменена', () => { S.content.tone = old; changed(); renderEditor(); }); },
  edit: (d) => { S.tab = 'books'; S.term = ''; S.filter = 'all'; S.open = S.pvBook = d.id; S.mode = 'book'; S.jump = d.field; preview(); },
  tab: (d) => { S.toTop = true; S.mode = ({house:'house', cab:'shelf'})[d.t] || 'home'; S.tab = d.t; S.open = null; S.adding = false; S.pasting = false; if (S.pvBook) S.pvBook = ''; if (d.t === 'house') refreshHouse(); preview(d.t === 'sub' ? 'podpiska' : null); },
  pv: (d) => { S.pv = d.v === '1'; },
  vnImport: () => { document.getElementById('vn-file')?.click();return false; },
  vnBanner: () => { S.pv=true;choosePage('house-home');preview('vn-title'); },
  vnMargo: () => changeEpisode(S,renderEditor,'margo'),
  vnRoman: () => changeEpisode(S,renderEditor,'roman'),
  vnToggle: () => changeEpisode(S,renderEditor,'toggle'),
  chapterSchedule: (d) => scheduleChapter(S,renderEditor,Number(d.id)),
  chapterCancel: (d) => cancelChapter(S,renderEditor,Number(d.id)),
  houseVisibility: () => saveHouseSettings(true),
  houseAnnouncement: () => saveHouseSettings(false),
  houseDraftSave: () => saveHouseDraft(),
  houseRefresh: () => {
    if (!(S.house.noteDirty || S.house.settingsDirty) || confirm('Загрузить сохранённую версию? Несохранённые изменения будут потеряны.')) refreshHouse(true);
    return false;
  },
  houseBookAdd: () => {
    const id = document.getElementById('house-book-choice').value;
    const b = S.content.books.find(x=>x.id===id);
    if (!b || houseBelongs(b)) return false;
    const was = b.series && 'Книга выйдет из цикла «'+b.series+'». ';
    if ((was || !b.hidden) && !confirm((was || '')+'Добавить книгу в «Высотку»?')) return false;
    const list = houseOrder(); b.series = 'Высотка'; assignHouseOrder([...list,b]); changed(); return true;
  },
  houseBookRemove: (d) => {
    const b = S.content.books.find(x=>x.id===d.id);
    if (!b || !houseBelongs(b) || !confirm('Убрать книгу из «Высотки»? Она останется в каталоге, скрытая от читательниц.')) return false;
    b.series = ''; b.seriesNo = ''; b.hidden = true; assignHouseOrder(houseOrder()); changed(); return true;
  },
  houseBookMove: (d) => {
    const books = houseOrder(), i = books.findIndex(b=>b.id===d.id), j = i+Number(d.step);
    if (i<0 || j<0 || j>=books.length) return false;
    [books[i],books[j]]=[books[j],books[i]]; assignHouseOrder(books); changed(); return true;
  },
  open: (d) => {
    S.open = S.open === d.id ? null : d.id;
    if (S.open && S.tab === 'blocks') preview(d.id);
    if (S.tab === 'books') { S.pvBook = S.open || ''; S.mode = S.open ? 'book' : 'home'; preview(); }
  },
  move: (d) => {
    const L = listOf(d.s), i = L.findIndex((x) => x.id === d.id), j = i + Number(d.d);
    if (j < 0 || j >= L.length) return false;
    [L[i], L[j]] = [L[j], L[i]];
    changed(d.s === 'block' ? d.id : null);
  },
  bsMove: (d) => {
    const L = bookOrder(S.content), i = L.indexOf(d.k), j = i + Number(d.d);
    if (i < 0 || j < 0 || j >= L.length) return false;
    [L[i], L[j]] = [L[j], L[i]];
    S.content.bookOrder = L; bsPreview(); changed();
  },
  bsHide: (d) => {
    const H = new Set(S.content.bookHide || []);
    if (H.has(d.k)) H.delete(d.k); else H.add(d.k);
    S.content.bookHide = [...H]; bsPreview(); changed();
  },
  hide: (d) => { const o = target(d.s, d.id); o.hidden = !o.hidden; changed(); toast(o.hidden ? 'Скрыто с сайта' : 'Снова на сайте'); },
  del: (d) => {
    const snap = structuredClone(S.content);
    const o = target(d.s, d.id);
    if (d.s === 'block') S.content.blocks = S.content.blocks.filter((x) => x.id !== d.id);
    else {
      S.content.books = S.content.books.filter((x) => x.id !== d.id);
      for (const b of S.content.blocks) { if (b.book === d.id) b.book = ''; if (Array.isArray(b.books)) b.books = b.books.filter((x) => x !== d.id); }
    }
    changed();
    toast(d.s === 'block' ? `Блок «${BLOCKS[o.type].name}» удалён` : `Книга «${plain(o.title)}» удалена`, () => { S.content = snap; changed(); renderEditor(); });
  },
  adding: () => { S.adding = !S.adding; },
  addBlock: (d) => {
    const proto = DEFAULT_CONTENT.blocks.find((b) => b.type === d.t);
    const nb = { ...newBlock(d.t), ...(proto ? structuredClone(proto) : {}), id: newId('k'), menu: '' };
    if (d.t === 'books') nb.title = 'Все книги';
    if (d.t === 'text') nb.title = 'Новый блок';
    const at = S.content.blocks.findIndex((b) => b.id === S.open);
    S.content.blocks.splice(at >= 0 ? at + 1 : S.content.blocks.length, 0, nb);
    S.open = nb.id; S.adding = false;
    changed(nb.id);
  },
  addBook: () => {
    S.tab = 'books'; S.mode = 'book'; S.term = ''; S.filter = 'all'; S.toTop = true;
    const b = { ...newBook(), title: 'Новая книга', hidden:true };
    S.content.books.unshift(b);
    S.open = b.id; S.pvBook = b.id;
    changed();
  },
  rmimg: (d) => { const o = target(d.s, d.id); o[d.k] = (o[d.k] || []).filter((_, i) => i !== Number(d.i)); changed(); },
  pal: (d) => { S.content.palette = d.p; changed(); },
  noimg: (d) => { const o = target(d.s, d.id); o[d.k] = ''; changed(); },
  out: async () => { await S.store.signOut(); if (S.store.local) toast('В пробном режиме выходить некуда'); return false; },
  retry: () => { loadAll(); return false; },
  reset: async () => {
    const email = document.getElementById('l-email').value.trim();
    const err = document.getElementById('l-err');
    if (!email) { err.textContent = 'Впишите почту — пришлём ссылку для нового пароля.'; return false; }
    try { await S.store.reset(email); toast('Письмо для нового пароля отправлено'); } catch (x) { err.textContent = authError(x); }
    return false;
  },
  copyRules: async () => { await copy(RULES, 'rules-text'); return false; },
  reSubs: () => { S.subs = null; loadSubs(); },
  reRaf: () => {
    if (S.save !== 'ok' || S.drawing) { toast('Дождитесь сохранения'); return false; }
    S.raf = null; loadRaf();
  },
  propOk: (d) => { const p = PROPOSALS[Number(d.i)], t = propTarget(p.at), was = t.o[t.f]; t.o[t.f] = p.to; changed(); toast('Принято: ' + p.where, () => { t.o[t.f] = was; changed(); renderEditor(); }); },
  propNo: (d) => { const p = PROPOSALS[Number(d.i)]; S.content.propSkip = [...(S.content.propSkip || []), propKey(p)]; changed(); },
  propAll: () => {
    const snap = structuredClone(S.content);
    for (const p of pendingProps()) { const t = propTarget(p.at); t.o[t.f] = p.to; }
    changed(); toast('Новые тексты приняты', () => { S.content = snap; changed(); renderEditor(); });
  },
  copyText: async (d) => { await copy(d.v); return false; },
  draw: async () => {
    const t = todayIso(), fri = raffleFriday(t);
    if (S.drawing || t !== fri || !S.content.cabOn || !S.content.raffleOn || S.content.raffleLast === fri) return false;
    if (S.save !== 'ok') { toast('Сначала дождитесь сохранения'); return false; }
    if (!confirm('Выбрать победительницу и выдать один промокод в её кабинет?')) return false;
    S.drawing = true;
    document.querySelectorAll('[data-codes],[data-act="draw"]').forEach((el) => { el.disabled = true; });
    try {
      const [entries, wins, stock] = await Promise.all([S.store.listRaffle(), S.store.listWins(), S.store.getCodes()]);
      if (wins.some((x) => x.week === fri)) { toast('Подарок уже вручён'); return; }
      const used = new Set(wins.map((x) => x.code));
      const pools = Object.fromEntries(rafBooks().map((b) => [b.id, used.has(stock[b.id]?.[0]) ? [] : stock[b.id] || []]));
      const res = drawRaffle(entries, pools, wins, t);
      if (res.why) { toast({ empty:'Пока нет заявок', nocodes:'Нужны новые коды на выбранные книги', recent:'Все участницы уже получали подарок за последние 4 недели' }[res.why]); return; }
      const e = res.entry;
      const win = { uid:e.uid, email:e.email || '', name:e.name || '', book:e.book, bookTitle:plain(S.content.books.find((b) => b.id === e.book)?.title || ''), code:res.code, week:fri, at:new Date().toISOString() };
      stock[e.book] = await S.store.award(win);
      S.raf = { entries, wins:[win, ...wins], codes:stock, stored:structuredClone(stock) };
      S.drawn = win; S.content.raffleLast = fri; syncStock(); changed();
    } catch { toast('Выдача не подтверждена. Обновите заявки и проверьте историю.'); }
    finally { S.drawing = false; }
  },
  copySubs: async () => { await copy(S.subs.map((x) => x.email).join('\n')); return false; },
  csvSubs: () => {
    const rows = [['Имя', 'Почта', 'Дата', 'Откуда'], ...S.subs.map((x) => [x.name || '', x.email, String(x.at || '').slice(0, 10), x.src || ''])];
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'podpischiki.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return false;
  },
  delSub: async (d) => {
    const x = S.subs.find((y) => y.id === d.id);
    try { await S.store.delSub(d.id); S.subs = S.subs.filter((y) => y !== x); toast(`Адрес ${x.email} удалён`); } catch { toast('Не получилось удалить — попробуйте ещё раз'); }
  },
  copyAI: async () => { await copy(aiText()); return false; },
  pasting: () => { S.pasting = !S.pasting; },
  applyAI: () => {
    const raw = document.getElementById('ai-answer').value;
    let next;
    try { next = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch { next = null; }
    if (!next || !Array.isArray(next.blocks)) { toast('Не нашла в ответе содержимого сайта. Попросите нейросеть прислать его целиком одним блоком кода.'); return false; }
    const snap = structuredClone(S.content);
    S.content = normalize({ ...S.content, ...next });
    S.pasting = false;
    changed();
    toast('Ответ нейросети применён', () => { S.content = snap; changed(); renderEditor(); });
  },
  backup: () => {
    const blob = new Blob([JSON.stringify({ site: 1, content: S.content, imgs: S.imgs })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sait_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return false;
  },
};

app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (trial && e.target.closest('a')) { e.preventDefault(); toast('В пробном режиме внешние переходы отключены'); return; }
  if (!el || el.disabled) return;
  e.preventDefault();
  const r = await acts[el.dataset.act]?.(el.dataset, el, e);
  if (r !== false && S.phase === 'ready') renderEditor();
});

// порядок разделов виден на странице книги: если ни одна не открыта — первая видимая
function bsPreview() { S.mode = 'book'; if (!S.pvBook) S.pvBook = (S.content.books.find((b) => !b.hidden) || S.content.books[0])?.id || ''; }

// ---------- сохранение и предпросмотр ----------
let saveT = null, pvReady = false, pvT = null, pvGoto = null;
function changed(goto) {
  S.save = 'busy'; status();
  clearTimeout(saveT);
  saveT = setTimeout(saveNow, 800);
  preview(goto);
}
let saving = false;
async function saveNow() {
  saveT = null;
  if (saving) { saveT = setTimeout(saveNow, 400); return; }
  saving = true;
  try {
    for (const [id, list] of [...pendingCodes]) {
      await S.store.setCodes(id, list, S.raf.stored[id] || []);
      S.raf.stored[id] = list;
      if (pendingCodes.get(id) === list) pendingCodes.delete(id);
    }
    syncStock();
    await S.store.saveContent(S.content);
    S.save = saveT || pendingCodes.size ? 'busy' : 'ok';
  } catch (e) {
    S.save = 'bad';
    if (e.message === 'changed') toast('Запас изменился в другом окне. Скопируйте изменения и обновите страницу.');
    else setTimeout(() => { if (S.save === 'bad') changed(); }, 15000);
  } finally { saving = false; status(); }
}
function status() {
  const el = document.getElementById('saved');
  if (!el) return;
  el.className = 'saved' + (S.save === 'busy' ? ' busy' : S.save === 'bad' ? ' bad' : '');
  el.innerHTML = `<i></i>${S.save === 'busy' ? 'Сохраняю…' : S.save === 'bad' ? 'Не сохранилось' : trial ? 'Только здесь' : S.store?.local ? 'Пробный режим' : 'Всё сохранено'}`;
}
addEventListener('beforeunload', (e) => { if (S.save !== 'ok' || S.house?.noteDirty || S.house?.settingsDirty || S.house?.busy) { e.preventDefault(); e.returnValue = ''; } });

function preview(goto) {
  if (goto) pvGoto = goto;
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    const f = document.getElementById('pv');
    if (!f || !pvReady) return;
    const book = S.pvBook && normalize(S.content).books.find((b) => b.id === S.pvBook);
    let content = book?.hidden ? { ...S.content, books: S.content.books.map((b) => b.id === book.id ? { ...b, hidden:false } : b) } : S.content;
    if (S.mode === 'house' || S.mode === 'house-home') {
      const h = S.house, d = h.note;
      const notes = d?.text ? [{ id:d.id || 'draft', title:d.title || 'Черновик', text:d.text }] : [];
      content = { ...content, houseOn:true, houseNotes:notes, houseText:h.announcement.trim() || cabTeaser };
    } else content = { ...content, houseOn:false };
    f.contentWindow.postMessage({ kind: 'site', content, episode:S.tab==='house'?S.house.epCover:null, reader: S.mode === 'reader', house: S.mode === 'house', houseHome: S.mode === 'house-home', shelf: S.mode === 'shelf', imgs: S.imgs, goto: pvGoto, book: book ? book.url : '' }, location.origin);
    pvGoto = null;
  }, 120);
}
addEventListener('message',e=>{
  if(e.origin!==location.origin || e.source!==document.getElementById('pv')?.contentWindow ||
     S.tab!=='house' || !S.house.epCover)return;
  if(e.data?.kind==='vn-text' && Number.isSafeInteger(e.data.request)){
    const house=S.house;
    episodeText(house.episode.data).catch(()=>'').then(frag=>{
      if(S.house===house && S.tab==='house' && e.source===document.getElementById('pv')?.contentWindow)
        e.source.postMessage({kind:'vn-text',request:e.data.request,frag},location.origin);
    });
  }else if(e.data?.kind==='vn-preview' && ['margo','roman'].includes(e.data.role)){
    changeEpisode(S,renderEditor,e.data.role);
  }
});
addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.kind === 'ready') { pvReady = true; preview(); } });

function applyColors() {
  const c = colors(S.content);
  const [, , day, night] = tone(S.content);
  document.documentElement.style.setProperty('--day', day);
  document.documentElement.style.setProperty('--night', night);
  document.documentElement.style.setProperty('--a1', c.a1);
  document.documentElement.style.setProperty('--a2', c.a2);
}

// ---------- картинки ----------
// Сжимаем на телефоне до ~1100 px — картинка ложится в базу и быстро грузится у читателей
async function shrink(file) {
  const img = await createImageBitmap(file);
  let max = 1100, q = 0.85;
  for (;;) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const d = cv.toDataURL('image/jpeg', q);
    if (d.length < 700000 || max < 400) return d;
    max = Math.round(max * 0.8); q = Math.max(0.7, q - 0.05);
  }
}
async function uploadImg(el, files) {
  const o = target(el.dataset.s, el.dataset.id);
  S.save = 'busy'; status();
  try {
    for (const file of el.dataset.multi ? [...files].slice(0, 6 - (o[el.dataset.k] || []).length) : [files[0]]) {
      const data = await shrink(file);
      const id = newId('i');
      await S.store.putImg(id, data);
      S.imgs[id] = data;
      if (el.dataset.multi) o[el.dataset.k] = [...(o[el.dataset.k] || []), id]; else o[el.dataset.k] = id;
    }
    changed();
    renderEditor();
  } catch {
    S.save = 'ok'; status();
    toast('Не получилось загрузить картинку. Попробуйте другой файл (JPG или PNG).');
  }
}

async function restore(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch { d = null; }
  if (!d?.content?.blocks) { toast('Это не копия сайта'); return; }
  const snap = structuredClone(S.content);
  for (const [id, data] of Object.entries(d.imgs || {})) if (!S.imgs[id]) { await S.store.putImg(id, data); S.imgs[id] = data; }
  S.content = normalize(d.content);
  changed(); renderEditor();
  toast('Сайт восстановлен из копии', () => { S.content = snap; changed(); renderEditor(); });
}

// ---------- нейросеть ----------
function aiText() {
  const types = Object.entries(BLOCKS).map(([t, d]) => `${t} — ${d.name}`).join('; ');
  return `Это содержимое моего авторского сайта (я пишу любовные романы). Помоги улучшить тексты: [напишите, что нужно].

Правила ответа: верни ВЕСЬ JSON целиком одним блоком кода. Не меняй поля id, type, cover, photo. Можно менять тексты, порядок блоков (массив blocks), добавлять блоки и книги (новый id — любая уникальная строка).
- blocks — блоки сайта сверху вниз; типы: ${types}
- books — книги, у каждой своя страница: title, series (цикл) и seriesNo (номер), status: writing (пишется) или done (завершена), tagline (крючок — одна фраза), tags (тропы через запятую), ann (аннотация), quotes (цитаты через пустую строку), excerpt (отрывок), heroes (строки «Имя — описание»), reviews (отзывы), mood и short (для подборок). Не выдумывай цитаты, отрывки и отзывы — только из текста книги, который я дам
- *слово в звёздочках* — тонкий акцент; hidden: true — скрыто с сайта; menu — пункт меню сверху

\`\`\`json
${JSON.stringify(S.content, null, 2)}
\`\`\``;
}

async function copy(text, fallbackId) {
  try { await navigator.clipboard.writeText(text); toast('Скопировано'); } catch {
    const el = fallbackId && document.getElementById(fallbackId);
    if (el) { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); }
    toast('Не получилось скопировать — выделите текст и скопируйте вручную');
  }
}

// ---------- уведомление с «Вернуть» ----------
function toast(text, undo) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">Вернуть</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.remove(); };
  document.body.append(t);
  setTimeout(() => t.remove(), undo ? 8000 : 3500);
}
