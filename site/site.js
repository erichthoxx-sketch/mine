import { sampleKey, storyOf, textAvailable } from './house-reading.js';
import { scheduledNovel, loadDueChapters } from './house-chapters.js';
import { mountEpisode, clearEpisode, previewEpisode, publicSample } from './episode.js';
import { setHeightFavicon } from './height-favicon.js';
import { housePreviewBooks, houseSlots, renderHousePreview, connectHouse } from './house-preview.js';
import { reader, readingShelf, remember, readState } from './reading.js';
// Сайт автора: главная или страница книги (?kniga=адрес). Сначала — сохранённое в браузере (мгновенно), потом свежее.
import { publicContent } from './public.js';
import { parseManifest, publishedHref, canonicalBook, seoTitle } from './seo-routes.js';
import { fmt, readyBooks, raffleLive, renderHouse, houseHomeCard, tone, findBook, renderSite, renderBook, renderPrivacy, renderReader, DEFAULT_CONTENT, normalize, safeUrl, esc, MSG_DONE } from './content.js';
import { loadPublic, subscribe, sendLetter, checkHouseMail, subscribeHouse, LOCAL } from './data.js';

const CACHE = 'lanaSite.cache';
const $ = (id) => document.getElementById(id);
const preview = new URLSearchParams(location.search).has('preview');
// страница книги: ./?kniga=адрес или «настоящий» адрес /kniga/адрес/ (его видят поисковики — scripts/site-seo.mjs)
let bookKey = new URLSearchParams(location.search).get('kniga') || decodeURIComponent((/^\/kniga\/([^/]+)/.exec(location.pathname) || [])[1] || '');
const privacyPage = new URLSearchParams(location.search).has('privacy') || /^\/privacy\/?$/.test(location.pathname);
const publishedRoutes = parseManifest(document.getElementById('seo-public-routes')?.textContent);
const staticCanonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
const seoPage = !!document.querySelector('script[type="application/ld+json"]');
let readKey = new URLSearchParams(location.search).get('chitat') || '';
// окно подписки: переменные — здесь, в самом начале (иначе show() из памяти браузера падал, и свежие тексты не загружались)
const POP = 'lanaSite.pop', POP_T = 'lanaSite.popT', POP_DAYS = 14;
let popT = 0, popStart = Date.now(), popEl = null, popExit = null, popIO = null;
const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* без памяти */ } } };
const popSpent = () => Number(ss.get(POP_T) || 0) + (Date.now() - popStart);
addEventListener('pagehide', () => ss.set(POP_T, String(popSpent())));
let current = null; // что сейчас на экране — нужно форме подписки (подарок, текст «готово»)
let shownImgs = {};
// Личный кабинет читателя (вход в шапке, ./?kabinet) — подгружается отдельно, основной сайт его не ждёт
const qs = new URLSearchParams(location.search);
if (!preview && qs.get('episode') === 'book' && !readKey) {
  qs.delete('episode');
  qs.set('chitat',sampleKey);
  readKey = sampleKey;
  history.replaceState(null,'','./?'+qs);
}
const samplePage = !preview && readKey === sampleKey;
let readingRequest = 0;
let cab = null;
// кабинет грузится, только если он включён в админке («Кабинет» → «Показывать личный кабинет на сайте»)
let cabLoading = false;
const loadCab = () => { if (cab || cabLoading || preview) return; cabLoading = true; import('./cabinet.js' + ((/\?v=[^&]+/.exec(import.meta.url) || [''])[0])).then((m) => { cab = m; if (current) show(current, shownImgs); }).catch(() => { cabLoading = false; if (cabPage) $('top').innerHTML = '<div class="wrap sec">Не удалось открыть библиотеку. <a class="lnk" href="./?kabinet">Повторить</a></div>'; }); };
let shelfPreview = false;
let housePage = false;
let housePreviewHome = false, episodeArt = null;
let housePreviewBook = '';
const housePreviewSlots = houseSlots();
let trustedHouse = null;
let currentPublicBase = null;
// Older or offline snapshots deliberately never grant access to the House.
const cabPage = qs.has('kabinet') ? 'kabinet' : '';

// Яндекс Метрика: счётчик из «Общее»; не в предпросмотре админки и не при проверке на своём компьютере
let ymId = '';
function metrika(c) {
  const id = String(normalize(c).metrika || '').replace(/\D/g, '');
  if (!id || ymId || preview || LOCAL) return;
  ymId = id;
  window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
  window.ym.l = 1 * new Date();
  const s = document.createElement('script');
  s.async = true; s.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + id;
  document.head.appendChild(s);
  window.ym(Number(id), 'init', { ssr: true, webvisor: true, clickmap: true, trackLinks: true, accurateTrackBounce: true });
}
// Цели: «Читать» (переход на площадку), подписка, подарок, Telegram — видны в «Директе» → Аналитика → Сайт
const goal = (name, params) => { if (ymId && window.ym) window.ym(Number(ymId), 'reachGoal', name, params); };

function show(content, imgs, sample) {
  if (!preview) {
    content = publicContent(content, trustedHouse);
    housePage = content.houseOn && qs.has('vysotka') && !bookKey && !readKey && !privacyPage && !cabPage;
  }
  current = content || DEFAULT_CONTENT;
  const c = normalize(current);
  const [, , day, night, soft] = tone(c);
  const set = (k, v) => document.documentElement.style.setProperty(k, v);
  set('--day', day); set('--night', night); set('--soft', soft);
  if (!cabPage) metrika(current);
  // Released chapter text lives only in this rendering pass, never in currentPublicBase or the site cache.
  const readerContent = sample && !samplePage && readKey && scheduledNovel(sample)
    ? {...c, books:c.books.map(b=>b.id===sample.id?{...b,frag:sample.frag}:b)} : current;
  let r = readKey ? renderReader(readerContent, imgs || {}, readKey) : bookKey ? renderBook(current, imgs || {}, bookKey) : privacyPage ? renderPrivacy(current, imgs || {}) : null;
  if (samplePage) {
    if (sample) r = renderReader(current, imgs || {}, readKey, sample);
    else {
      r = renderSite(current, imgs || {});
      const message = sample === null
        ? 'Сейчас текст недоступен. <a class="lnk" href="./">На главную</a>'
        : 'Открываем книгу…';
      r.main = '<section class="wrap sec" role="status">'+message+'</section>';
      r.title = 'Чтение · ' + c.name;
    }
  }
  if (housePage && c.houseOn) {
    r = renderHouse(c, imgs || {}, qs.get('vysotka'));
    if (preview) {
      const chosen = housePreviewBooks(c).find(b => b.url === housePreviewBook || b.id === housePreviewBook);
      const book = chosen && renderBook({ ...c, books:c.books.map(b => b.id === chosen.id ? { ...b, hidden:false } : b) }, imgs || {}, housePreviewBook);
      if (book) r = { ...book, main:'<div class="wrap"><button class="hp-back" type="button" data-hp-back>← К Высотке</button></div>' + book.main };
      else r.main = renderHousePreview(c, imgs || {}, housePreviewSlots);
    } else if (!c.houseNotes.some(n=>n.id===qs.get('vysotka'))) {
      r.main = renderHousePreview(c, imgs || {}, housePreviewSlots, {publicView:true,state:readState()});
    }
  }
  if (preview && shelfPreview) {
    r = renderSite(c, imgs);
    r.main = `<section class="cab"><div class="wrap cab-narrow"><h1 class="cab-h">Кабинет</h1>
      ${c.localShelf ? readingShelf(c, false, true) : ''}
      ${c.cabOn ? `<h2>${fmt(c.cabIntro)}</h2><p>${esc(c.cabText)}</p><button class="btn btn-dark">${esc(c.cabBtnNew)}</button>` : ''}</div></section>`;
  }
  if (!r && readKey) r = renderBook(current, imgs || {}, readKey); // фрагмента нет — страница книги
  const isBook = !!r && !!bookKey && !readKey;
  const visibleBook = sample || ((isBook || readKey) && findBook(c, readKey || bookKey));
  // Выбор касается только реально доступной Высотки, не главной и не остальных книг.
  const heightBook = visibleBook && String(visibleBook.series || '').trim().toLowerCase() === 'высотка';
  setHeightFavicon('page', !!(c.houseOn && (housePage || heightBook)));
  if (!r) r = renderSite(content || DEFAULT_CONTENT, imgs || {}); // книги нет (скрыли, сменили адрес) — главная
  if (preview && housePreviewHome && !housePage && !bookKey) {
    const promo = houseHomeCard(c, { preview:true });
    const home = renderSite({ ...c, houseOn:false }, imgs || {});
    r = home;
    r.housePromo = promo;
    r.houseAfter = c.blocks.find(b => b.type === 'book' && home.shown.includes(b.id))?.id ||
      c.blocks.find(b => b.type === 'hero' && home.shown.includes(b.id))?.id;
  }
  shownImgs = imgs || {};
  const cabOn = c.cabOn !== false || c.localShelf;
  if (cabOn && !readKey) loadCab();
  const cp = cabOn && cab && cabPage ? cab.page(normalize(current), shownImgs, cabPage) : null;
  if (cp) r = { ...r, main: cp.main, title: cp.title };
  else if (cabPage && cabOn) r = { ...r, main: '<div class="wrap sec">Открываю кабинет…</div>' }; // кабинет ещё грузится — не мелькаем главной
  document.documentElement.style.setProperty('--a1', r.colors.a1);
  document.documentElement.style.setProperty('--a2', r.colors.a2);
  document.body.classList.toggle('is-book', isBook);
  $('head').innerHTML = r.head;
  $('top').innerHTML = r.main;
  if (r.housePromo) {
    const after = r.houseAfter && document.getElementById(r.houseAfter);
    if (after) after.insertAdjacentHTML('afterend',r.housePromo);
    else $('top').insertAdjacentHTML('beforeend',r.housePromo);
  }
  $('foot').innerHTML = r.foot;
  const renderStories = story => {
    const hp = $('top').querySelector('.hp');
    if (!hp) return;
    const open = hp.querySelector('.hp-shelf')?.open;
    const expanded = hp.querySelector('.hp-show-full');
    hp.outerHTML = renderHousePreview(c, imgs || {}, housePreviewSlots,
      { publicView:!preview, story, state:preview?{}:readState() });
    connectHouse($('top'));
    if (open) $('hp-komorka').open = true;
    if (expanded) $('top').querySelector('[data-hp-toggle]')?.click();
  };
  if (housePage) connectHouse($('top'));
  if (preview && episodeArt && (housePreviewHome || housePage)) previewEpisode($('top'),episodeArt,c,renderStories);
  if (!preview && !cabPage && !privacyPage && !readKey) mountEpisode($('top'),c,trustedHouse,bookKey,goal,renderStories);
  // заголовок вкладки, собранный для поисковиков (scripts/site-seo.mjs), не перебиваем — он полнее
  const bookCanonical = visibleBook && (!sample || !samplePage) ? canonicalBook(visibleBook, publishedRoutes) : '';
  const effectiveCanonical = housePage && c.houseOn ? ('?vysotka=' + encodeURIComponent(qs.get('vysotka') || '')) : bookCanonical || (privacyPage && c.privacy ? (publishedRoutes.privacy ? '/privacy/' : '/?privacy') : readKey || privacyPage || cabPage ? '' : '/');
  const isMatchingStatic = seoPage && !readKey && !privacyPage && !cabPage && !housePage && staticCanonical === location.origin + effectiveCanonical && location.pathname === effectiveCanonical;
  if (!isMatchingStatic) document.title = isBook && visibleBook && !preview ? seoTitle(visibleBook, c.name || 'Автор') : r.title;
  canonical(effectiveCanonical);
  try { sessionStorage.removeItem('siteReload'); } catch { /* без хранилища */ }
  watchCta();
  if (cabOn) cab?.after(normalize(current), shownImgs, bookKey, () => show(current, shownImgs));
  let done = false;
  try { done = localStorage.getItem('lanaSite.subscribed') || ''; } catch { /* без памяти */ }
  const f = document.querySelector('[data-sub]');
  if (done && f && !preview) {
    f.querySelector('.sub-row').hidden = true;
    f.querySelector('.consent').hidden = true;
    const m = f.querySelector('.sub-msg'); m.hidden = false; m.innerHTML = done === 'wait' ? waitHtml(normalize(current)) : giftHtml(normalize(current));
  }
  pismoNote(normalize(current));
  reader(sample || findBook(c, readKey), preview, goal);
  if (!preview) { enhance(c); if (housePage && c.houseOn) showHouseNewsletter(c); }
  if (cabPage && cp && location.hash === '#friday') document.getElementById('friday')?.scrollIntoView();
  setTimeout(popArm, 0);
  const d = document.querySelector('meta[name="description"]');
  if (d && r.description && !isMatchingStatic) d.setAttribute('content', r.description);
  // Only rewrite links for pages actually present in this build. Preview and
  // books first published since the last build keep legacy working query links.
  if (!preview && !LOCAL) for (const a of document.querySelectorAll('a[href]')) {
    const old = a.getAttribute('href'), href = publishedHref(old, publishedRoutes);
    if (href !== old) a.setAttribute('href', href);
  }
}

function enhance(c) {
  const state = readState(), latest = c.houseNotes?.[0]?.id || '';
  const hero = document.querySelector('.hero');
  if (hero && c.localShelf) {
    const resume = readingShelf(c, true);
    if (resume) hero.insertAdjacentHTML('beforebegin', `<div class="wrap home-resume">${resume}</div>`);
  }
  if (hero && raffleLive(c) && readyBooks(c).length) {
    document.querySelector('.house-card, #foot')?.insertAdjacentHTML('beforebegin',
      '<a class="friday" href="./?kabinet#friday">Пятничный подарок · Выбрать книгу →</a>');
  }
  const follow = document.querySelector('[data-follow]');
  if (follow && c.localShelf) {
    if (state.follow) remember({ latest });
    let enabled = !!state.follow;
    const label = () => {
      follow.textContent = enabled ? 'Слежу за записками ✓' : 'Следить за записками';
      follow.setAttribute('aria-pressed', enabled);
    };
    label();
    follow.onclick = () => {
      if (!remember({ follow: !enabled, latest })) { follow.textContent = 'Память браузера недоступна'; return; }
      enabled = !enabled; label();
      if (enabled) goal('house_follow');
    };
  } else if (follow) { follow.parentNode.nextElementSibling.hidden = true; follow.remove(); }
  if (c.houseOn && state.follow && latest && latest !== state.latest && !housePage) {
    document.querySelectorAll('a[href="./?vysotka"]').forEach((a) => a.classList.add('unread'));
  }
  const share = document.querySelector('.share-house');
  if (share) share.onclick = async () => {
    const url = location.origin + location.pathname + '?vysotka=' + encodeURIComponent(qs.get('vysotka') || '');
    try {
      if (navigator.share) await navigator.share({ title: document.title, url });
      else { await navigator.clipboard.writeText(url); share.textContent = 'Ссылка скопирована'; }
      goal('house_share');
    } catch (e) { if (e.name !== 'AbortError') prompt('Ссылка на страницу', url); }
  };
  const calendar = document.querySelector('[data-calendar]');
  if (calendar) {
    const d = calendar.dataset.calendar.replaceAll('-', '');
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    calendar.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR','VERSION:2.0',
      'PRODID:-//lanafreitag.ru//RU','BEGIN:VEVENT','UID:vysotka-' + d + '@lanafreitag.ru',
      'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d, 'SUMMARY:Лана Фрейтаг — Высотка',
      'URL:https://lanafreitag.ru/?vysotka','END:VEVENT','END:VCALENDAR',''].join('\r\n'));
    calendar.onclick = () => goal('house_calendar');
  }
}

// Кнопка «Читать» внизу экрана на телефоне — только когда главная кнопка книги ушла из виду
let ctaObs = null;
function watchCta() {
  ctaObs?.disconnect();
  document.body.classList.remove('cta-off');
  const main = document.querySelector('.bk-top .btn-dark');
  if (!main || !('IntersectionObserver' in window)) return;
  ctaObs = new IntersectionObserver(([e]) => document.body.classList.toggle('cta-off', !e.isIntersecting && e.boundingClientRect.top < 0));
  ctaObs.observe(main);
}

// после загрузки главной по ссылке «./#блок» — доскроллить до блока
function toHash() {
  if (bookKey || !location.hash || location.hash.length < 2) return;
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

// В админке читалка открывается внутри предпросмотра и не записывает личную закладку.
let previewTextRequest = 0;
function previewText(book) {
  const result = renderReader(current,shownImgs,'',book);
  if (!result) return;
  const y = scrollY;
  $('top').innerHTML = result.main;
  reader(book,true,goal);
  for (const a of $('top').querySelectorAll('.rd-back,.rd-end>.lnk')) a.onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    show(current,shownImgs);
    scrollTo({top:y,behavior:'instant'});
  };
  scrollTo({top:0,behavior:'instant'});
}

const SHOPS = /litnet|litres|litmarket|litgorod|author\.today|bookmate|ozon|wildberries/i;
document.addEventListener('click', (e) => {
  const shelf = document.querySelector('.hp-shelf[open]');
  if (shelf && !shelf.contains(e.target)) shelf.open = false;
  if (preview && (housePage || housePreviewHome)) {
    const a = e.target.closest('a[href^="./?chitat="]');
    if (a) {
      e.preventDefault();
      const key = new URL(a.href).searchParams.get('chitat');
      const book = normalize(current).books.find(b => b.url === key || b.id === key);
      if (textAvailable(book)) previewText(book);
      else if (key === sampleKey && episodeArt) {
        parent.postMessage({kind:'vn-text',request:++previewTextRequest}, location.origin);
      }
      return;
    }
  }
  const out = e.target.closest('a[href^="http"]');
  if (out && !preview) {
    const h = out.hostname || '';
    if (out.closest('.sub-msg')) goal('gift');
    else if (/t\.me|telegram/i.test(h)) goal('telegram');
    else if (SHOPS.test(h)) goal('read', { book: readKey || bookKey || out.closest('[data-title]')?.dataset.title || 'glavnaya', shop: h.replace(/^www\./, '') });
  }
  // меню на телефоне: открыть/закрыть; нажали пункт — закрылось
  const btn = e.target.closest('.menu-btn');
  const nav = $('mnav');
  if (btn && nav) { nav.hidden = !nav.hidden; btn.setAttribute('aria-expanded', String(!nav.hidden)); return; }
  if (nav && e.target.closest('.mnav a')) { nav.hidden = true; document.querySelector('.menu-btn')?.setAttribute('aria-expanded', 'false'); }
  // «Все книги»: фильтр по циклам
  const chip = e.target.closest('.chip');
  if (chip) {
    const box = chip.closest('section');
    box.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === chip)));
    box.querySelectorAll('.grid .card').forEach((x) => { x.hidden = !!chip.dataset.g && x.dataset.g !== chip.dataset.g; });
    return;
  }
  if (preview && housePreviewHome && e.target.closest('[data-hp-open]')) {
    housePage = true;
    show(current, shownImgs); scrollTo(0,0);
    return;
  }
  if (housePage) {
    const expand = e.target.closest('[data-hp-toggle]');
    if (expand) {
      const open = expand.closest('.hp-building').classList.toggle('hp-show-full');
      expand.setAttribute('aria-expanded', String(open));
      expand.textContent = open ? 'Свернуть Дом ↑' : 'Весь Дом ↓';
      return;
    }
  }
  if (preview && housePage) {
    const pick = e.target.closest('[data-hp-book],[data-hp-back]');
    if (pick) {
      housePreviewBook = pick.dataset.hpBook || '';
      show(current, shownImgs);
      scrollTo(0, 0);
      $('top').querySelector('h1')?.setAttribute('tabindex','-1');
      $('top').querySelector('h1')?.focus({preventScroll:true});
      return;
    }
  }
  // в предпросмотре админки ссылки не уводят со страницы
  if (preview) {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    const h = a.getAttribute('href') || '';
    if (h.includes('#')) document.getElementById(h.split('#')[1])?.scrollIntoView({ behavior: 'smooth' });
  }
});

// Подписка: почта → база; сразу показываем подарок. Уже подписанным — тоже подарок, без повторной формы
function showHouseNewsletter(c) {
  const target = $('top');
  const generation = target.firstElementChild;
  if (!c.mailUrl || !generation) return;
  checkHouseMail(c.mailUrl, AbortSignal.timeout(4000)).then(enabled => {
    if (!enabled || !housePage || trustedHouse?.visible !== true || target.firstElementChild !== generation) return;
    target.insertAdjacentHTML('beforeend', `<section class="wrap sec hp-news"><h2>Новые записки на почту</h2>
      <form class="sub-f" data-house-sub>
        <div class="sub-row"><input type="email" name="email" required autocomplete="email" placeholder="Ваша почта" aria-label="Ваша почта"><button class="btn btn-dark" type="submit">Подписаться на записки</button></div>
        <input type="text" name="site" hidden tabindex="-1" autocomplete="off">
        <label class="consent"><input type="checkbox" name="ok" required> <span>Хочу получать только новые записки этой рассылки${c.privacy ? ' · <a href="./?privacy">Конфиденциальность</a>' : ''}</span></label>
        <p class="sub-msg" role="status" hidden></p>
      </form></section>`);
  });
}
document.addEventListener('submit', async (e) => {
  const form = e.target.closest?.('[data-house-sub]');
  if (!form || preview) return;
  e.preventDefault();
  if (!housePage || trustedHouse?.visible !== true || !form.reportValidity()) return;
  const btn = form.querySelector('button[type="submit"]'), message = form.querySelector('[role="status"]');
  const v = new FormData(form);
  btn.disabled = true; message.hidden = false; message.textContent = 'Сохраняем подписку…';
  try {
    const result = await subscribeHouse(current?.mailUrl, {email:String(v.get('email') || '').trim(),site:String(v.get('site') || '')});
    message.textContent = result.already ? 'Этот адрес уже подписан на записки.' : 'Готово: вы подписаны только на записки.';
    form.reset();
  } catch { message.textContent = 'Не удалось подписаться. Попробуйте еще раз.'; }
  finally { btn.disabled = false; }
});
const SUBD = 'lanaSite.subscribed';
// свой сервис писем: сначала письмо «Подтвердите подписку»
const waitHtml = (c) => esc(c.subWait || 'Проверьте почту: в письме — кнопка «Подтвердить».');
// пришли по ссылке из письма: ?pismo=ok (подтвердила) | unsub (отписалась) | net (ссылка устарела)
const pismo = qs.get('pismo') || '';
if (pismo && !preview) {
  try { if (pismo === 'ok') localStorage.setItem(SUBD, '1'); if (pismo === 'unsub') localStorage.removeItem(SUBD); } catch { /* без памяти */ }
  history.replaceState(null, '', location.pathname + location.search.replace(/[?&]pismo=[^&]*/, '').replace(/^&/, '?') + location.hash);
}
function pismoNote(c) {
  if (!pismo || preview || document.querySelector('.pismo')) return;
  const t = { ok: c.pismoOk || c.subDone || 'Подписка подтверждена.', unsub: c.pismoUnsub || 'Вы отписались — писем больше не будет.', net: c.pismoNet || 'Ссылка устарела. Оставьте почту на сайте еще раз.' }[pismo];
  if (!t) return;
  const n = document.createElement('div');
  n.className = 'pismo'; n.setAttribute('role', 'status'); n.textContent = t;
  document.body.appendChild(n);
  setTimeout(() => n.classList.add('out'), 7000);
  setTimeout(() => n.remove(), 8000);
}
function giftHtml(c) {
  const u = safeUrl(c.giftUrl);
  return `${esc(c.subDone || 'Готово, спасибо!')}${u ? ` <a class="btn btn-dark" href="${esc(u)}" target="_blank" rel="noopener">Скачать «${esc(c.giftName || 'книгу')}»</a>` : ''}`;
}
// «Письмо автору»: раскрыть лист под «Об авторе» и отправить через сервис писем
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.letter-open');
  if (!b) return;
  const f = b.parentElement.querySelector('[data-letter-form]'), open = f.hidden;
  f.hidden = !open; b.setAttribute('aria-expanded', String(open));
  b.classList.toggle('on', open);
  if (open) setTimeout(() => (f.name.value ? f.text : f.name).focus({ preventScroll: true }), 60);
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-letter-form]');
  if (!f) return;
  e.preventDefault();
  const msg = f.querySelector('.letter-msg');
  const say = (t, bad) => { msg.hidden = false; msg.classList.toggle('bad', !!bad); msg.textContent = t; };
  const email = f.email.value.trim(), text = f.text.value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Проверьте почту — в адресе ошибка, а мне нужно куда-то ответить.', true);
  if (text.length < 5) return say('Напишите хотя бы пару слов.', true);
  if (!f.ok.checked) return say('Поставьте галочку — без нее не могу сохранить адрес для ответа.', true);
  if (preview) return say('Так письмо и уйдёт (в предпросмотре не отправляется).');
  const btn = f.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await sendLetter(normalize(current), { name: f.name.value.trim(), email, text, hp: f.site.value, src: bookKey ? 'kniga:' + bookKey : 'glavnaya' });
    goal('letter');
    f.classList.add('sent');
    const done = esc((f.dataset.done || '').trim() || MSG_DONE).split('{почта}').join(esc(email));
    f.innerHTML = `<div class="lbl">Письмо автору</div><p class="letter-done">${done}</p>`;
  } catch {
    say('Не получилось отправить — проверьте интернет и нажмите еще раз.', true);
  } finally { btn.disabled = false; }
});

document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-sub]');
  if (!f) return;
  e.preventDefault();
  const msg = f.querySelector('.sub-msg');
  const email = f.email.value.trim();
  const say = (html, bad) => { msg.hidden = false; msg.classList.toggle('bad', !!bad); msg.innerHTML = html; };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Проверьте почту — в адресе ошибка.', true);
  if (!f.ok.checked) return say('Поставьте галочку согласия — без нее не могу присылать письма.', true);
  if (preview) return say(giftHtml(normalize(current)));
  // Не оставляем ложных событий Метрики и не отправляем ловушку с заполненным полем.
  if (f.elements.namedItem('site')?.value) return say(waitHtml(normalize(current)));
  const btn = f.querySelector('button');
  btn.disabled = true;
  try {
    const from = f.dataset.from === 'popup' ? 'okno' : '';
    const res = await subscribe(normalize(current), email, (from ? from + ':' : '') + (bookKey ? 'kniga:' + bookKey : 'glavnaya'), '', f.elements.namedItem('site')?.value || '');
    try { localStorage.setItem(SUBD, res.confirm ? 'wait' : '1'); } catch { /* без памяти */ }
    goal('subscribe', { from: from || bookKey || 'glavnaya' });
    if (from) setTimeout(() => popClose(false), 6000);
    f.querySelector('.sub-row').hidden = true;
    f.querySelector('.consent').hidden = true;
    say(res.confirm ? waitHtml(normalize(current)) : giftHtml(normalize(current)));
  } catch {
    say('Не получилось отправить — проверьте интернет и нажмите еще раз.', true);
  } finally { btn.disabled = false; }
});

if (preview) {
  // Предпросмотр в админке: содержимое и что показать (главную или книгу) приходят из окна админки
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== location.origin || !e.data) return;
    if (e.data.kind==='vn-text' && episodeArt && e.data.request===previewTextRequest) {
      if (typeof e.data.frag === 'string' && e.data.frag) {
        previewText({...storyOf(normalize(current),episodeArt,true).entry, frag:e.data.frag});
      } else alert('Не удалось открыть текст книги. Обновите предпросмотр.');
      return;
    }
    if (e.data.kind !== 'site') return;
    previewTextRequest++;
    const was = readKey + ':' + bookKey + ':' + housePage + ':' + shelfPreview;
    bookKey = e.data.book || '';
    readKey = e.data.reader ? bookKey : '';
    if (!e.data.house || !housePage) housePreviewBook = '';
    episodeArt=e.data.episode;
    housePage = !!e.data.house; housePreviewHome = !!e.data.houseHome; shelfPreview = !!e.data.shelf;
    const y = scrollY;
    show(e.data.content, e.data.imgs);
    scrollTo({ top: was === readKey + ':' + bookKey + ':' + housePage + ':' + shelfPreview ? y : 0, behavior: 'instant' });
    if (e.data.goto && !bookKey) document.getElementById(e.data.goto)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  parent.postMessage({ kind: 'ready' }, location.origin);
} else {
  let cached = null;
  if (!LOCAL) try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { /* нет кэша */ }
  if (samplePage) $('top').innerHTML = '<section class="wrap sec" role="status">Открываем книгу…</section>';
  else if (cached) { show(cached.content, cached.imgs); toHash(); }
  const savePublicSnapshot = (d) => {
    if (LOCAL) return;
    const content = publicContent(d.content); // never cache authenticated note contents or visibility
    try { localStorage.setItem(CACHE, JSON.stringify({content,imgs:d.imgs})); }
    catch { try { localStorage.setItem(CACHE, JSON.stringify({content,imgs:{}})); } catch { /* нет места */ } }
  };
  const applyPublic = (d,force=false) => {
    trustedHouse = d.houseV1 || null;
    currentPublicBase = d.content;
    const visibleContent = publicContent(d.content, trustedHouse);
    const catalog = readKey ? findBook(visibleContent,readKey) : null;
    const timedReader = trustedHouse?.visible === true && scheduledNovel(catalog) && textAvailable(catalog);
    if (samplePage || timedReader) {
      const request = ++readingRequest, house = trustedHouse;
      const baseBook = textAvailable(catalog) ? Promise.resolve(catalog) : publicSample(visibleContent,house).catch(()=>null);
      baseBook.then(book => book ? loadDueChapters(book,house).catch(()=>book) : book).then(book => {
        if (request === readingRequest) show(d.content,d.imgs,book);
      });
      if (!samplePage) savePublicSnapshot(d);
      return;
    }
    readingRequest++;
    if (force || !current || JSON.stringify(visibleContent) !== JSON.stringify(current) || JSON.stringify(d.imgs) !== JSON.stringify(shownImgs)) {
      show(d.content,d.imgs);
    }
    savePublicSnapshot(d);
  };
  // Свежий публичный запрос; повторяем после короткого сетевого сбоя.
  const fresh = n => loadPublic(cached?.imgs || {}).then(d => {
    applyPublic(d);
    if (!cached) toHash();
    cached = {imgs:d.imgs};
  }).catch(() => {
    if (n < 2) setTimeout(() => fresh(n + 1), 2500 * (n + 1));
    else if (!cached || samplePage) { show(null, {}, null); toHash(); }
  });
  fresh(0);
  const withdraw=()=>{
    if(!trustedHouse?.visible)return;
    readingRequest++;clearEpisode();trustedHouse=null;show(currentPublicBase,shownImgs,null);
  };
  addEventListener('pagehide',withdraw);
  addEventListener('pageshow',event=>{if(event.persisted)fresh(0)});
  // вернулась во вкладку сайта (например, после правки в админке) — подтягиваем свежее; страница не прыгает
  let freshAt = Date.now();
  // вышла новая версия сайта — открытая давно вкладка перезагрузится сама (иначе так и показывает старое)
  const MY_V = (/[?&]v=([^&]+)/.exec(import.meta.url) || [])[1] || '';
  const checkVersion = async () => {
    if (!MY_V || MY_V === '__V__' || LOCAL || document.activeElement?.matches?.('input,textarea') || popEl) return false;
    try {
      const t = await (await fetch(location.pathname + '?vc=' + Date.now(), { cache: 'no-store' })).text();
      const v = (/site\.js\?v=([^"'&]+)/.exec(t) || [])[1];
      if (v && v !== MY_V) { location.reload(); return true; }
    } catch { /* нет сети — проверим позже */ }
    return false;
  };
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || Date.now() - freshAt < 5000) return;
    freshAt = Date.now();
    if (await checkVersion()) return;
    loadPublic(shownImgs).then(d => {
      const y = scrollY;
      applyPublic(d,!!trustedHouse?.visible); scrollTo(0,y);
    }).catch(() => {
      if (!trustedHouse?.visible) return;
      withdraw();
    });
  });
}

// Окно подписки (09.11.2026, владелица: «стильный попап… по времени и по содержанию как топовый маркетолог»).
// Правила: не сразу — после 40 с на сайте (время копится по страницам за визит, админка → Подписка → «Через сколько секунд»);
// на компьютере — раньше, если курсор уходит к вкладкам (хочет уйти), но не раньше 15 с; один раз за визит; закрыли — 14 дней не показываем;
// в читалке — только когда дочитала фрагмент до конца; не показываем подписанным, на политике, в предпросмотре и когда форма подписки уже на экране.
// (переменные окна подписки объявлены в начале файла — show() вызывается раньше, чем код дойдёт сюда)
function popAllowed(c) {
  if (document.getElementById('episode-player') || preview || privacyPage || cabPage || popEl || c.subOn === false || c.popOn === false) return false;
  try {
    if (localStorage.getItem(SUBD)) return false;
    const off = Number(localStorage.getItem(POP) || 0);
    if (off && Date.now() - off < POP_DAYS * 864e5) return false;
  } catch { /* без памяти — показываем по обычным правилам */ }
  return !ss.get(POP);
}
function popArm() {
  clearTimeout(popT);
  if (popIO) { popIO.disconnect(); popIO = null; }
  if (popExit) { document.removeEventListener('mouseout', popExit); popExit = null; }
  const c = normalize(current);
  if (readKey || housePage || !popAllowed(c)) return;
  const need = Math.max(15, Number(c.popDelay) || 40) * 1000;
  popT = setTimeout(() => popOpen('time'), Math.max(1000, need - popSpent()));
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    popExit = (e) => { if (!e.relatedTarget && e.clientY <= 4 && popSpent() > 15000) popOpen('exit'); };
    document.addEventListener('mouseout', popExit);
  }
}
function popOpen(why) {
  const c = normalize(current);
  if (readKey || housePage || !popAllowed(c)) return;
  // форма подписки уже на экране — не дублируем, попробуем чуть позже
  const inline = document.getElementById('podpiska')?.getBoundingClientRect();
  if (inline && inline.top < innerHeight && inline.bottom > 0) { if (why === 'time') popT = setTimeout(() => popOpen('time'), 20000); return; }
  ss.set(POP, '1');
  const head = c.popHead || (c.giftName ? `«${c.giftName}» *в подарок*` : c.subHead || 'Новые книги *первой*');
  const text = c.popText || c.subText || '';
  const el = document.createElement('div');
  el.className = 'pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'pop-h');
  const f = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<span class="it">$1</span>');
  el.innerHTML = `<button class="pop-x" type="button" aria-label="Закрыть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <img class="pop-bear" src="hero-bear-round.jpg?6" alt="" aria-hidden="true">
    ${c.subTitle ? `<div class="lbl">${esc(c.subTitle)}</div>` : ''}
    <h2 id="pop-h">${f(head)}</h2>
    ${text ? `<p class="pop-t">${f(text)}</p>` : ''}
    <form class="sub-f" data-sub data-from="popup" novalidate>
      <input type="text" name="site" hidden tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="sub-row"><input type="email" name="email" required autocomplete="email" placeholder="Ваша почта" aria-label="Ваша почта"><button class="btn btn-dark" type="submit">${esc(c.subBtn || 'Подписаться')}</button></div>
      <label class="consent"><input type="checkbox" name="ok" required> <span>${esc(c.consent || 'Соглашаюсь получать письма')}${c.privacy ? ' — <a href="./?privacy">политика конфиденциальности</a>' : ''}</span></label>
      <p class="sub-msg" role="status" hidden></p>
    </form>`;
  document.body.appendChild(el);
  popEl = el;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  el.querySelector('.pop-x').onclick = () => popClose(true);
  goal('popup', { why });
}
function popClose(byHand) {
  if (!popEl) return;
  if (byHand) { try { localStorage.setItem(POP, String(Date.now())); } catch { /* без памяти */ } }
  const el = popEl; popEl = null;
  const box = document.getElementById('podpiska'); if (box && box.hidden) box.hidden = false;
  el.classList.remove('on');
  setTimeout(() => el.remove(), 500);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popEl) popClose(true); });

// Один адрес страницы для поисковиков: ./?kniga=… и /kniga/…/ — одна и та же книга (на предпросмотре и в кабинете — не трогаем)
function canonical(path) {
  if (preview || !/lanafreitag\.ru$/.test(location.hostname)) return;
  let l = document.querySelector('link[rel="canonical"]');
  if (!path) { l?.remove(); return; }
  if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.appendChild(l); }
  l.href = location.origin + (path.startsWith('?') ? '/' : '') + path;
}
// На страницах /kniga/…/ стоит <base href="/">: ссылки «#раздел» иначе уводили бы на главную — прокручиваем на месте
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || preview || !document.querySelector('base')) return;
  const el = document.getElementById(a.getAttribute('href').slice(1));
  if (!el) return; // раздела на этой странице нет (например, полка книг) — пусть ведёт на главную
  e.preventDefault();
  el.scrollIntoView({ behavior: 'smooth' });
});
