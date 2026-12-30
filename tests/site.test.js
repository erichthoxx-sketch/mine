import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSite, renderBook, renderPrivacy, withUtm, normalize, safeUrl, fmt, colors, slugify, seriesBooks, bookLinks, DEFAULT_CONTENT, newBlock, newBook, BLOCKS } from '../site/content.js';
import { RULES } from '../site/admin/rules.js';

const ex = () => structuredClone(DEFAULT_CONTENT);

test('сайт: пример собирается из всех видимых блоков, меню — из блоков с пунктом меню', () => {
  const r = renderSite(null);
  for (const b of DEFAULT_CONTENT.blocks) assert.equal(r.main.includes(`id="${b.id}"`), !b.hidden && b.type !== 'books', b.type);
  assert.match(r.head, /href="\.\/#k8">Книги</);
  assert.ok(!r.head.includes('Все книги'), 'все книги уже в цикле — блока и пункта меню нет');
  assert.match(r.main, /<span class="it">с риском<\/span>/);
  assert.equal(r.colors.a1, '#8a9aa6');
});

test('сайт: первый экран — медведь в тумане с обложки (или своё фото), без обложек книг; карточки ведут на страницы книг', () => {
  const c = ex();
  const r = renderSite(c);
  const hero = r.main.slice(0, r.main.indexOf('id="k3"'));
  assert.ok(!hero.includes('class="cover'), 'обложек на первом экране нет');
  assert.match(hero, /<img src="hero-freitag.jpg"/);
  assert.match(hero, /href="\.\/\?kniga=razvod-dlya-chernoy-vdovy"/);
  c.blocks[0].photo = 'p1';
  assert.match(renderSite(c, { p1: 'data:image/jpeg;base64,AA' }).main, /class="hero-mist"[^>]*><img src="data:image\/jpeg;base64,AA"/);
  c.blocks[0].photo = ''; c.blocks[0].art = false;
  assert.ok(!renderSite(c).main.includes('hero-mist'));
  assert.match(r.main, /class="card[^"]*" href="\.\/\?kniga=alpiyskiy-razvod"/);
});

test('сайт: подписка внизу каждой страницы, без повтора меню; выключается', () => {
  const c = ex();
  const r = renderSite(c);
  assert.match(r.foot, /Торжественно <span class="it">клянусь<\/span>/); // пока подарка нет — «одно письмо»
  assert.match(renderSite({ ...c, giftName: 'Проданная ночь' }).foot, /«Проданная ночь» <span class="it">в подарок<\/span>/);
  assert.match(r.foot, /data-sub/);
  assert.match(r.foot, /name="site" hidden tabindex="-1" autocomplete="off" aria-hidden="true"/);
  assert.match(renderBook(c, {}, 'alpiyskiy-razvod').foot, /name="site" hidden tabindex="-1"/);
  const popup = readFileSync(new URL('../site/site.js', import.meta.url), 'utf8');
  assert.match(popup.slice(popup.indexOf('data-from="popup"')), /name="site" hidden tabindex="-1"/);

  assert.match(r.foot, /href="\.\/\?privacy"/);
  assert.ok(!r.foot.includes('Об авторе'), 'меню в подвале не повторяется');
  assert.match(renderBook(c, {}, 'alpiyskiy-razvod').foot, /data-sub/);
  c.subOn = false;
  assert.ok(!renderSite(c).foot.includes('data-sub'));
});

test('сайт: читателю — статус без глав и авторских листов', () => {
  const r = renderBook(ex(), {}, 'alpiyskiy-razvod');
  assert.match(r.main, /Завершена/);
  assert.ok(!/а\.л\.|\d+\s*глав|\d+\s*гл\./i.test(r.main));
});

test('сайт: скрытый блок и скрытая книга не показываются', () => {
  const c = ex();
  c.blocks.find((b) => b.type === 'about').hidden = true;
  c.books.find((b) => b.id === 'b3').hidden = true;
  const r = renderSite(c);
  assert.ok(!r.main.includes('id="k6"'));
  assert.ok(!r.main.includes('Звериная'));
  assert.equal(renderBook(c, {}, 'zverinaya-tropa-dlya-dvoih'), null);
});

test('сайт: текст владелицы экранируется, опасные ссылки не проходят', () => {
  assert.equal(fmt('<b>*a*</b>'), '&lt;b&gt;<span class="it">a</span>&lt;/b&gt;');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('t.me/lana'), 'https://t.me/lana');
  const c = ex();
  c.books[1].title = '<img src=x onerror=alert(1)>';
  c.books[1].litnet = 'javascript:alert(1)';
  c.books[1].links = 'Плохой — javascript:alert(2)';
  const all = renderSite(c).main + renderBook(c, {}, c.books[1].id).main;
  assert.ok(!all.includes('<img src=x'));
  assert.ok(!all.includes('javascript:'));
});

test('сайт: адреса страниц книг — латиницей, без повторов', () => {
  assert.equal(slugify('Развод для черной вдовы'), 'razvod-dlya-chernoy-vdovy');
  const c = normalize({ v: 4, books: [{ id: 'a1', title: 'Тише *воды*' }, { id: 'a2', title: 'Тише воды' }, { id: 'a3', title: 'X', slug: 'Моя-книга' }], blocks: [] });
  assert.deepEqual(c.books.map((b) => b.url), ['tishe-vody', 'tishe-vody-a2', 'moya-kniga']);
});

test('страница книги: главная кнопка — первая площадка, остальные сайты — ссылками, пустые разделы скрыты', () => {
  const c = ex();
  Object.assign(c.books[1], { litnet: 'https://litnet.com/a', litres: 'https://litres.ru/b', links: 'Author.Today — https://author.today/c' });
  assert.deepEqual(bookLinks(c.books[1]).map(([n]) => n), ['Литнет', 'Литрес', 'Author.Today']);
  const r = renderBook(c, {}, 'alpiyskiy-razvod');
  assert.match(r.main, /class="btn btn-dark" href="https:\/\/litnet.com\/a\?utm_source=lanafreitag.ru&amp;utm_medium=site&amp;utm_campaign=alpiyskiy-razvod"[^>]*>Читать на Литнете/);
  assert.match(r.main, /<a class="btn btn-line" href="https:\/\/author.today\/c\?utm_source=lanafreitag.ru/);
  assert.match(r.main, /Цикл «С кем я, черт возьми, связалась» · книга 1/);
  assert.match(r.main, /class="excerpt"/);
  assert.ok(!r.main.includes('Читатели'), 'отзывов нет — раздела нет');
  assert.ok(!r.main.includes('class="collage'), 'фото нет — коллажа нет');
  assert.match(r.main, /href="\.\/\?kniga=zverinaya-tropa-dlya-dvoih">Следующая книга/);
  assert.match(r.main, /class="bk-sticky"/);
  assert.equal(r.title, 'Альпийский развод — Лана Фрейтаг');
});

test('страница книги: коллаж — только с фото и пока не выключен', () => {
  const c = ex();
  c.books[1].collage = ['i1', 'i2', 'i3'];
  const imgs = { i1: 'data:image/jpeg;base64,AA', i2: 'data:image/jpeg;base64,BB', i3: 'data:image/jpeg;base64,CC' };
  assert.match(renderBook(c, imgs, 'alpiyskiy-razvod').main, /class="bk-sec collage n3"/);
  c.books[1].collageOn = false;
  assert.ok(!renderBook(c, imgs, 'alpiyskiy-razvod').main.includes('class="collage'));
});

test('цикл: книги встают сами по номеру, новая книга цикла появляется без правки блока', () => {
  const c = ex();
  assert.deepEqual(seriesBooks(normalize(c), 'С кем я, черт возьми, связалась').map((b) => b.id), ['b2', 'b3', 'b1']);
  c.books.push({ ...newBook(), id: 'b9', title: 'Четвертая', series: 'С кем я, черт возьми, связалась', seriesNo: 4 });
  const r = renderSite(c);
  const ser = r.main.slice(r.main.indexOf('id="k8"'), r.main.indexOf('id="k5"'));
  assert.deepEqual([...ser.matchAll(/<span class="num"><b>(\d+)<\/b>([^<]+)</g)].map((m) => m[1] + ' ' + m[2]),
    ['01 Книга 1', '02 Книга 2', '03 Книга 3 · пишу сейчас', '04 Книга 4 · пишу сейчас']);
});

test('все книги: фильтр по циклам появляется, когда есть из чего выбирать', () => {
  const c = ex();
  assert.ok(!renderSite(c).main.includes('class="chips"'));
  c.books.push({ ...newBook(), id: 'b8', title: 'Отдельная' });
  const r = renderSite(c);
  assert.match(r.main, /class="chips"/);
  assert.match(r.main, /data-g="Отдельные книги">Отдельные книги/);
  assert.match(r.head, /href="\.\/#k9">Все книги</);
});

test('сайт: старые и неполные данные не ломают страницу', () => {
  const c = normalize({ v: 4, name: 'Лана', blocks: [{ id: 'x', type: 'нет такого' }, { id: 'y', type: 'text', title: 'Привет' }] });
  assert.equal(c.blocks.length, 1);
  assert.match(renderSite(c).main, /Привет/);
  assert.deepEqual(colors({ palette: 'custom', a1: '#000000', a2: 'плохой' }), { a1: '#000000', a2: '#d3dbe0' });
  for (const t of Object.keys(BLOCKS)) assert.equal(typeof renderSite({ v: 4, blocks: [newBlock(t)] }).main, 'string');
  assert.equal(renderBook({ v: 4, books: [], blocks: [] }, {}, 'нет'), null);
});

test('сайт: первый пример обновляется до нового, правки владелицы остаются', () => {
  const her = { v: 1, name: 'Лана Фрейтаг', palette: 'summer', foot: 'Telegram — \nЛитнет — ', headBtn: 'Telegram',
    books: [{ id: 'b1', title: 'Соль *на губах*', mood: 'Если хочется моря', status: 'writing', done: 14, total: 24, al: '7,8' },
      { id: 'b4', title: 'Моя книга', mood: 'Чтобы поплакать', status: 'done' }],
    blocks: [{ id: 'k1', type: 'hero', label: 'Любовные романы · новые главы на Литнете', title: 'Мой заголовок', book: 'b1' },
      { id: 'k5', type: 'quote', label: 'Из книги', text: '«Я не просила тебя остаться. Я просто оставила дверь открытой — на всякий случай, на всю жизнь».', cite: '«Север и август», глава 9' }] };
  const c = normalize(her);
  assert.equal(c.palette, 'fog');
  assert.equal(c.books[0].title, 'Развод *для черной вдовы*');
  assert.equal(c.books.find((b) => b.id === 'b4').title, 'Моя книга');
  assert.equal(c.blocks[0].title, 'Мой заголовок');
  assert.match(c.blocks.find((b) => b.id === 'k5').text, /Собственный муж/);
  assert.ok(c.blocks.some((b) => b.type === 'series'));
  assert.ok(c.blocks.some((b) => b.type === 'books'));
  const again = normalize(c);
  assert.equal(again.blocks.length, c.blocks.length);
});

test('сайт: «В жизни все не так…» владелица попросила заменить — заголовок по книгам', () => {
  const c = normalize({ v: 1, palette: 'fog', blocks: [{ id: 'k1', type: 'hero', title: 'В жизни\n*все не так*\nкак на самом деле', book: 'b1' }] });
  assert.equal(c.blocks[0].title, 'Любовь *с риском* для жизни');
  assert.equal(c.palette, 'fog');
});

test('меню: вместо «Дневник» — значок Telegram сразу на канал', () => {
  const c = ex();
  c.blocks.find((b) => b.type === 'tg').url = 't.me/lana';
  const r = renderSite(c);
  assert.match(r.head, /class="tg-ico" href="https:\/\/t.me\/lana" target="_blank"[^>]*aria-label="Telegram"/);
  assert.ok(!r.head.includes('Дневник'));
  // блок «Подписка» удалён, ссылка — только в «Общем»: всё равно самолётик, без кнопки в рамке
  c.blocks = c.blocks.filter((b) => b.type !== 'tg');
  c.headUrl = 'https://t.me/lanafreitag';
  const h = renderSite(c).head;
  assert.match(h, /class="tg-ico" href="https:\/\/t.me\/lanafreitag"/);
  assert.ok(!h.includes('btn-line'));
});

test('сайт: Метрика — счётчик по умолчанию, предупреждение в политике; своя метка ссылки не затирается', () => {
  const c = ex();
  assert.equal(normalize({ v: 4, blocks: [] }).metrika, '113843691');
  assert.match(renderPrivacy(c).main, /Яндекс Метрику/);
  c.metrika = '';
  assert.ok(!renderPrivacy(c).main.includes('Метрику'));
  assert.equal(withUtm('https://litnet.com/ref/abc?utm_source=tg', 'x'), 'https://litnet.com/ref/abc?utm_source=tg');
});

test('сайт: правила Firebase в админке совпадают с firestore.rules', () => {
  assert.equal(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), RULES);
});

test('сайт: прежние тексты подписки с подарком сами сменились на «одно письмо», свои — не трогаются', () => {
  const old = { subText: 'Оставьте почту — пришлю книгу в подарок. А потом буду писать только о важном: новые книги и главы, обложки до премьеры.', subBtn: 'Получить книгу', giftName: 'Проданная ночь', giftUrl: '' };
  const n = normalize(old);
  assert.equal(n.giftName, ''); assert.equal(n.subBtn, 'Хочу узнать первой');
  assert.equal(normalize({ subText: 'Я пишу только в день, когда выходит мой новый роман. Одно письмо — и ничего больше: ни рассылок, ни акций, ни напоминаний.', subBtn: 'Жду письма' }).subBtn, 'Хочу узнать первой');
  const mine = normalize({ ...old, subText: 'Мой текст' });
  assert.equal(mine.giftName, 'Проданная ночь'); assert.equal(mine.subText, 'Мой текст');
});

test('сайт: ознакомительный фрагмент — главы, паузы, читалка и ссылка со страницы книги', async () => {
  const { fragBlocks, renderReader } = await import('../site/content.js');
  assert.deepEqual(fragBlocks('Пролог\nПервый абзац.\n***\nВторой.\nГлава 1. Чужой\nТретий.'),
    [{ h: 'Пролог' }, { p: 'Первый абзац.' }, { br: true }, { p: 'Второй.' }, { h: 'Глава 1. Чужой' }, { p: 'Третий.' }]);
  const c = ex();
  assert.equal(renderReader(c, {}, 'alpiyskiy-razvod'), null); // фрагмента нет — читалки нет
  const b = c.books.find((x) => /Альпийский/.test(x.title)); b.frag = 'Глава 1\nОна посмотрела на горы.';
  const r = renderReader(c, {}, 'alpiyskiy-razvod');
  assert.match(r.main, /Ознакомительный фрагмент/); assert.match(r.main, /<h2>Глава 1<\/h2>/);
  assert.match(renderBook(c, {}, 'alpiyskiy-razvod').main, /\?chitat=alpiyskiy-razvod/);
  // конец фрагмента: площадка — первая ссылка книги, текст — из админки, сам меняется после завершения
  b.litnet = ''; b.litres = 'https://www.litres.ru/x'; b.status = 'writing';
  assert.match(renderReader(c, {}, 'alpiyskiy-razvod').main, /на площадке «Литрес»: я выкладываю новые главы, пока пишу/);
  b.status = 'done';
  assert.match(renderReader(c, {}, 'alpiyskiy-razvod').main, /Книга целиком — на площадке «Литрес»/);
  c.rdDone = 'Вся история — на {площадка}, *целиком*.'; c.rdTitle = '';
  const r2 = renderReader(c, {}, 'alpiyskiy-razvod').main;
  assert.match(r2, /Вся история — на Литрес, <span class="it">целиком<\/span>/); assert.match(r2, /Что будет/);
});

test('страница книги: разделы в порядке из админки, скрытые не показываются', async () => {
  const { renderBook, DEFAULT_CONTENT, normalize, bookOrder } = await import('../site/content.js');
  const c = normalize(structuredClone(DEFAULT_CONTENT));
  const b = c.books.find((x) => x.litnet) || c.books[0];
  b.litnet ||= 'https://litnet.com/ru/book/x'; b.quotes = 'Цитата раз'; b.excerpt = 'Абзац отрывка';
  const pos = (html, cls) => html.indexOf(cls);
  let h = renderBook(c, {}, b.url || b.id).main;
  assert.ok(pos(h, 'bk-final') > pos(h, 'class="qs"')); // по умолчанию призыв — в конце
  c.bookOrder = ['final', 'excerpt'];
  assert.deepEqual(bookOrder(c).slice(0, 3), ['final', 'excerpt', 'quotes']); // остальные — следом в прежнем порядке
  h = renderBook(c, {}, b.url || b.id).main;
  assert.ok(pos(h, 'bk-final') < pos(h, 'class="excerpt"'));
  c.bookHide = ['final'];
  assert.equal(renderBook(c, {}, b.url || b.id).main.includes('bk-final'), false);
});

test('главная: блок «Призыв «Читать» (тёмная полоса)» — книга, которую пишу сейчас', async () => {
  const { renderSite, DEFAULT_CONTENT, normalize, newBlock } = await import('../site/content.js');
  const c = normalize(structuredClone(DEFAULT_CONTENT));
  const w = c.books.find((x) => x.status === 'writing');
  w.litnet = 'https://litnet.com/ru/book/x';
  c.blocks.push(newBlock('now'));
  let h = renderSite(c, {}).main;
  assert.match(h, /bk-final/); assert.match(h, /Пишу сейчас · читайте первыми/); assert.match(h, /Читать на Литнете/);
  c.blocks.at(-1).label = 'Читайте вместе со мной';
  assert.match(renderSite(c, {}).main, /Читайте вместе со мной/);
  for (const b of c.books) { b.litnet = ''; b.links = ''; }
  assert.doesNotMatch(renderSite(c, {}).main, /bk-final/); // нет ссылки — полосы нет
});

test('главная: «Книга крупно» — «Та, что пишу сейчас» сама меняется на новую книгу', async () => {
  const { renderSite, DEFAULT_CONTENT, normalize } = await import('../site/content.js');
  const c = normalize(structuredClone(DEFAULT_CONTENT));
  const k = c.blocks.find((x) => x.type === 'book');
  const w = c.books.find((x) => x.status === 'writing');
  assert.equal(k.book, ''); // подпись «пишу сейчас» про книгу, которую пишу, — блок стал автоматическим
  const other = c.books.find((x) => x !== w);
  w.status = 'done'; other.status = 'writing'; other.title = 'Новая *книга*';
  assert.match(renderSite(c, {}).main, /Новая <span class="it">книга<\/span>/);
  k.book = w.id; k.label = 'Любимая'; // выбранная вручную книга остаётся
  assert.equal(normalize(c).blocks.find((x) => x.type === 'book').book, w.id);
});

test('сайт: общая метка для ссылок на площадки — из админки, можно вставить целую ссылку', async () => {
  const { withUtm, utmParams, renderBook, DEFAULT_CONTENT, normalize } = await import('../site/content.js');
  assert.equal(withUtm('https://litnet.com/ru/book/x', 'kniga', 'utm_source=site&utm_medium=nov'), 'https://litnet.com/ru/book/x?utm_source=site&utm_medium=nov&utm_campaign=kniga');
  assert.equal(withUtm('https://litnet.com/ru/book/x', 'kniga', 'https://litnet.com/ru/book/x?utm_source=a&utm_campaign=dekabr'), 'https://litnet.com/ru/book/x?utm_source=a&utm_campaign=dekabr');
  assert.equal(withUtm('https://litnet.com/ru/book/x', 'kniga', ''), 'https://litnet.com/ru/book/x'); // пусто — без метки
  assert.deepEqual(utmParams('?utm_source=a&utm_medium=b'), [['utm_source', 'a'], ['utm_medium', 'b']]);
  const c = normalize(structuredClone(DEFAULT_CONTENT));
  const b = c.books[0]; b.litnet = 'https://litnet.com/ru/book/x';
  c.utm = 'utm_source=lana&utm_medium=noyabr';
  assert.match(renderBook(c, {}, b.url).main, /utm_source=lana&amp;utm_medium=noyabr/);
});

test('сайт: жанр книги — курсивом под названием на странице книги и мелко в карточке', async () => {
  const { renderBook, renderSite, genreOf, DEFAULT_CONTENT, normalize } = await import('../site/content.js');
  assert.deepEqual(genreOf({ genre: 'Остросюжетный любовный роман · Криминальный любовный роман' }), ['Остросюжетный любовный роман', 'Криминальный любовный роман']);
  const c = normalize(structuredClone(DEFAULT_CONTENT));
  const b = c.books[0]; b.genre = 'Остросюжетный любовный роман · Криминальный любовный роман';
  assert.match(renderBook(c, {}, b.url).main, /<p class="genre">Остросюжетный любовный роман\u00a0· Криминальный любовный роман<\/p>/);
  assert.match(renderSite(c, {}).main, /<span class="genre-s">Остросюжетный любовный роман<\/span>/);
  b.genre = '';
  assert.doesNotMatch(renderBook(c, {}, b.url).main, /class="genre"/);
});

test('сайт: переменные окна подписки объявлены до первого показа страницы (иначе сайт застревал на старом из памяти браузера)', async () => {
  const { readFileSync } = await import('node:fs');
  const s = readFileSync(new URL('../site/site.js', import.meta.url), 'utf8');
  assert.ok(s.indexOf("const POP = 'lanaSite.pop'") > 0);
  assert.ok(s.indexOf("const POP = 'lanaSite.pop'") < s.indexOf('if (cached) { show('));
  assert.ok(s.indexOf('let popT') < s.indexOf('if (cached) { show('));
});

test('витрина: фрагмент на первом экране, скрытые площадки не попадают в кнопки и ссылки', async () => {
  const { renderReader } = await import('../site/content.js');
  const c = normalize(ex()), b = c.books[0];
  Object.assign(b, { frag:'Пролог\nОтрывок', litnet:'https://litnet.com/book',
    litmarket:'https://litmarket.ru/a', litgorod:'https://litgorod.ru/b',
    links:'Другой адрес — https://www.litgorod.ru/c', show_litmarket:false, show_litgorod:false });
  assert.match(renderSite(c).main.split('</section>')[0], /Читать фрагмент/);
  for (const html of [renderSite(c).main, renderBook(c, {}, b.id).main, renderReader(c, {}, b.id).main]) {
    assert.match(html, /litnet\.com/);
    assert.doesNotMatch(html, /litmarket\.ru|litgorod\.ru/);
  }
  b.show_litmarket = true;
  assert.match(renderReader(c, {}, b.id).main, /litmarket\.ru/);
  assert.equal(b.litgorod, 'https://litgorod.ru/b');
  b.hidden = true;
  assert.equal(renderReader(c, {}, b.id), null);
  assert.ok(!renderSite(c).main.includes('?chitat=' + b.url));
});
test('оформление: шесть контрастных схем, незнакомый цвет безопасно заменяется первой схемой', async () => {
  const { TONES, tone } = await import('../site/content.js');
  const brightness = (hex) => hex.slice(1).match(/../g).reduce((sum, h, i) => {
    const v = parseInt(h, 16) / 255;
    return sum + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v+0.055)/1.055)**2.4);
  },0);
  assert.equal(new Set(TONES.map(([k]) => k)).size, 6);
  assert.equal(tone({ tone:'other' }), TONES[0]);
  for (const [k,,day,night] of TONES) {
    assert.equal(tone({ tone:k })[0], k);
    assert.ok((brightness('#faf8f3') + 0.05) / (brightness(day) + 0.05) >= 4.5);
    assert.ok((brightness(night) + 0.05) / (brightness('#211d20') + 0.05) >= 4.5);
  }
});
test('Высотка: календарь только при выбранной дате, записка по прямой ссылке, скрытые книги отсутствуют', async () => {
  const { renderHouse } = await import('../site/content.js');
  const c = normalize(ex());
  c.books[0].series = 'Высотка'; c.books[0].hidden = true;
  c.houseNotes = [{id:'n1',title:'Письмо',text:'<b>Текст</b>'}];
  const home = renderHouse(c, {}).main;
  assert.doesNotMatch(home, /data-calendar/); assert.ok(!home.includes(c.books[0].url));
  assert.match(home, /vysotka=n1/);
  assert.match(renderHouse(c, {}, 'n1').main, /&lt;b&gt;Текст/);
  c.houseDate = '2099-01-02'; assert.match(renderHouse(c, {}).main, /data-calendar/);
  c.houseOn = false;
  assert.doesNotMatch(renderSite(c).main + renderSite(c).head, /vysotka/);
});
test('Пятница: запас только для видимых площадок Литнета, московская граница дня', async () => {
  const { readyBooks, promoBooks, moscowDate } = await import('../site/content.js');
  const c = normalize(ex());
  c.books.forEach((b) => { b.litnet = 'https://litnet.com/b'; });
  c.books[0].hidden = true; c.books[1].show_litnet = false;
  assert.deepEqual(promoBooks(c).map((b) => b.id), [c.books[2].id]);
  c.rafAvailable = []; assert.equal(readyBooks(c).length,0);
  assert.equal(moscowDate(new Date('2027-01-07T21:00:00Z')), '2027-01-08');
});

test('пробный редактор читает только копию, не пишет на сайт и не получает подписчиц и коды', async () => {
  const { trialStore } = await import('../site/admin/trial.js');
  const data = { owner:'me', content:{ tone:'wine' }, imgs:{ x:'original' } };
  const ops = [];
  const source = new Proxy({ load: async (o) => { ops.push(o); return data; } }, {
    get: (t,k) => { assert.equal(k, 'load'); return t[k]; },
  });
  const demo = trialStore(source);
  const c = await demo.load(); c.content.tone = 'pine';
  await demo.saveContent(c.content); await demo.putImg('y','test'); await demo.delImg('x');
  await demo.setCodes('b',['test']); await demo.award({book:'b',code:'test',week:'2027-01-08'});
  assert.deepEqual(await demo.listSubs(), []);
  assert.deepEqual(await demo.listRaffle(), []);
  assert.deepEqual((await demo.load()).imgs,{ y:'test' });
  assert.equal((await demo.load()).content.tone,'pine');
  assert.equal(data.content.tone,'wine'); assert.deepEqual(data.imgs,{x:'original'});
  assert.deepEqual(ops,[{readOnly:true}]);
  assert.equal((await trialStore({load: async () => ({owner:'other'})}).load()).owner,'other');
});

test('Высотка: котик только в активной вкладке цикла/игры, прежние favicon возвращаются', async () => {
  const { setHeightFavicon, heightFavicon } = await import('../site/height-favicon.js');
  // Минимальный DOM head: проверяет узлы, а не подменяет глобальный document.
  function fixture() {
    const nodes = [];
    const mk = (tag, rel='', href='') => ({
      tag, rel, href,
      setAttribute(k, v) { this[k] = v; },
      replaceWith(n) { const at=nodes.indexOf(this); assert.notEqual(at,-1); nodes.splice(at,1,n); },
      remove() { const at=nodes.indexOf(this); assert.notEqual(at,-1); nodes.splice(at,1); },
    });
    const old = [mk('link','icon','bear-32.png?13'),mk('link','icon','data:image/svg+xml,bear'),mk('link','apple-touch-icon','bear-180.png'),mk('link','stylesheet','site.css')];
    nodes.push(...old);
    const icons=()=>nodes.filter(n=>n.tag==='link' && n.rel.split(' ').includes('icon'));
    return {doc:{ head:{querySelectorAll:icons,append:n=>nodes.push(n)},createElement:mk,createComment:()=>mk('comment')},old,icons,nodes};
  }
  const {doc,old,icons,nodes}=fixture();
  setHeightFavicon('page',false,doc);
  assert.deepEqual(nodes,old);
  setHeightFavicon('page',true,doc);
  assert.equal(icons().length,1);
  const cat=icons()[0];
  assert.equal(cat.href,heightFavicon);
  assert.equal(cat.type,'image/svg+xml');
  assert.equal(cat.sizes,'any');
  assert.match(decodeURIComponent(heightFavicon), /M13 25 C7 20 7 15 13 10/);
  assert.ok(nodes.includes(old[2]) && nodes.includes(old[3]),'иконка установки и CSS остаются');
  setHeightFavicon('page',true,doc);
  setHeightFavicon('player',true,doc);
  assert.deepEqual(icons(),[cat]);
  setHeightFavicon('player',false,doc);
  assert.deepEqual(icons(),[cat],'закрытие игры на странице Высотки оставляет котика');
  setHeightFavicon('page',false,doc);
  assert.deepEqual(nodes,old,'исходные узлы и порядок восстановлены');
  setHeightFavicon('player',true,doc);
  assert.equal(icons()[0].href,heightFavicon);
  setHeightFavicon('player',false,doc);
  assert.deepEqual(nodes,old,'закрытие игры с главной возвращает исходный favicon');
  const second=fixture();
  setHeightFavicon('player',true,second.doc);
  assert.deepEqual(nodes,old,'отдельный документ проигрывателя не меняет главную');
  setHeightFavicon('player',false,second.doc);
  assert.deepEqual(second.nodes,second.old);
});

test('Высотка: смена favicon подключена к видимому разделу и жизненному циклу проигрывателя', () => {
  const site=readFileSync(new URL('../site/site.js',import.meta.url),'utf8');
  const game=readFileSync(new URL('../site/episode.js',import.meta.url),'utf8');
  assert.match(site,/setHeightFavicon\('page', !!\(c\.houseOn && \(housePage \|\| heightBook\)\)\)/);
  assert.match(game,/dialog\.showModal\(\);\s*setHeightFavicon\('player',true\)/);
  assert.match(game,/classList\.remove\('vn-playing'\);\s*setHeightFavicon\('player',false\)/);
  assert.match(game,/setHeightFavicon\('player',true,frame\.contentDocument\)/);
});

test('Высотка: обращения к читательнице на вы, только три известных UI-строки', async () => {
  const { formalEpisodeBlob } = await import('../site/episode-copy.js');
  const source = [
    "if(!ui.saved.childNodes.length)ui.saved.textContent='Здесь будут твои закладки.';",
    "note('Выбери момент, с которого хочешь пойти другим путем. Новая закладка заменит старую.');",
    "note('Что Роман мог разглядеть в окне? Попробуй прочитать последнюю строчку.');",
    "voice.textContent='Здесь будут твои закладки.';",
    "const sample='Выбери момент, с которого хочешь пойти другим путем. Новая закладка заменит старую.';",
    "const line='Попробуй прочитать последнюю строчку.';"
  ].join('\n');
  const expected = [
    "if(!ui.saved.childNodes.length)ui.saved.textContent='Здесь будут ваши закладки.';",
    "note('Выберите момент, с которого хотите пойти другим путем. Новая закладка заменит старую.');",
    "note('Что Роман мог разглядеть в окне? Попробуйте прочитать последнюю строчку.');",
    "voice.textContent='Здесь будут твои закладки.';",
    "const sample='Выбери момент, с которого хочешь пойти другим путем. Новая закладка заменит старую.';",
    "const line='Попробуй прочитать последнюю строчку.';"
  ].join('\n');
  const original = new Blob([source],{type:'text/html;charset=utf-8'});
  const fixed = await formalEpisodeBlob(original);
  assert.equal(await fixed.text(),expected);
  assert.equal(await original.text(),source,'оригинальный Blob не изменен');
  assert.equal(fixed.type,original.type);
  assert.equal(await formalEpisodeBlob(fixed),fixed,'повторный запуск ничего не меняет');
  for (const html of ['unfamiliar',source.split('\n').slice(1).join('\n'),source+'\n'+source]) {
    const unknown=new Blob([html]);
    assert.equal(await formalEpisodeBlob(unknown),unknown,'незнакомая или неоднозначная разметка не меняется');
  }
  const game=readFileSync(new URL('../site/episode.js',import.meta.url),'utf8');
  const play=game.slice(game.indexOf('export async function playEpisode'));
  assert.ok(play.indexOf('await readerBlob(data)') < play.indexOf('await formalEpisodeBlob(blob)'));
  assert.ok(play.indexOf('await formalEpisodeBlob(blob)') < play.indexOf('URL.createObjectURL(blob)'));
  assert.ok(play.indexOf('await formalEpisodeBlob(blob)') < play.indexOf('await trackedEpisodeBlob(blob)'));
});

test('Высотка: favicon крупный, прозрачный, сохраняет точный контур кота', async () => {
  const { heightCat, heightFavicon } = await import('../site/height-favicon.js');
  const decode = uri => decodeURIComponent(uri.slice(uri.indexOf(',')+1));
  const approved = readFileSync(new URL('../site/vysotka-cat.svg',import.meta.url),'utf8').trim();
  assert.equal(decode(heightCat),approved,'навигационный кот не меняется');
  const icon = decode(heightFavicon);
  assert.match(icon,/viewBox="-0\.35 0\.3 46\.5 46\.5"/);
  assert.match(icon,/fill="none"/);
  assert.match(icon,/stroke-width="3\.5"/);
  assert.doesNotMatch(icon,/<(?:rect|circle|image)\b|background/);
  assert.match(icon,/prefers-color-scheme: dark/,'линия хорошо читается на темной теме');
  const paths = svg => [...svg.matchAll(/<path d="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(paths(icon),paths(approved),'утолщение линии не меняет ее траекторию');
});

test('Высотка: шапка новеллы — прозрачная подложка, линия и сглаживание сохранены', async () => {
  const { removeMarkMatte, transparentEpisodeMarkBlob } = await import('../site/episode-mark.js');
  const rgba=new Uint8ClampedArray([246,246,244,255,20,21,23,255,133,134,134,255]);
  assert.equal(removeMarkMatte(rgba),rgba);
  assert.deepEqual(Array.from(rgba.slice(0,4)),[20,21,23,0]);
  assert.deepEqual(Array.from(rgba.slice(4,8)),[20,21,23,255]);
  assert.deepEqual(Array.from(rgba.slice(8,11)),[20,21,23]);
  assert.ok(Math.abs(rgba[11]-128)<=1,'антиалиас сохраняет частичную прозрачность');
  for(const html of ['unfamiliar','{"mark":"data:image/png;base64,AAAA"};ui.mark.src=embeddedArt.mark;',
    '{"mark":"data:image/png;base64,AAAA","mark":"data:image/png;base64,BBBB"};ui.mark.src=embeddedArt.mark;']){
    const old=new Blob([html]);
    assert.equal(await transparentEpisodeMarkBlob(old,()=>{throw new Error('do not touch unknown logo')}),old);
  }
  const game=readFileSync(new URL('../site/episode.js',import.meta.url),'utf8');
  const play=game.slice(game.indexOf('export async function playEpisode'));
  assert.ok(play.indexOf('await readerBlob(data)') < play.indexOf('await transparentEpisodeMarkBlob(blob)'));
  assert.ok(play.indexOf('await transparentEpisodeMarkBlob(blob)') < play.indexOf('URL.createObjectURL(blob)'));
  assert.ok(play.indexOf('await transparentEpisodeMarkBlob(blob)') < play.indexOf('await trackedEpisodeBlob(blob)'));
});


test('Читательские системные подписи используют е, авторский текст и имена не нормализуются', async () => {
  const { renderHousePreview } = await import('../site/house-preview.js');
  const { readerError } = await import('../site/readers.js');
  const c=normalize(structuredClone(DEFAULT_CONTENT));
  for(const key of ['houseText','subText','privacy']) assert.doesNotMatch(c[key],/[Ёё]/,key);
  assert.doesNotMatch(renderHousePreview(c,{},undefined,{publicView:true}),/[Ёё]/);
  assert.equal(readerError({code:'auth/network-request-failed'}),'Нет интернета — попробуйте еще раз.');
  assert.equal(readerError({code:'other'}),'Не получилось. Попробуйте еще раз.');
  c.books[0].series='';
  const book=renderBook(c,{},c.books[0].url);
  assert.match(book.main,/Еще книги/);
  assert.doesNotMatch(book.main,/Ещё книги/);
  const edited={...c,houseText:'Авторский текст: всё ещё.',books:[{...c.books[0],title:'Ёлка',ann:'Реплика: всё ещё.'}]};
  const preserved=normalize(edited);
  assert.equal(preserved.houseText,edited.houseText);
  assert.equal(preserved.books[0].title,'Ёлка');
  assert.equal(preserved.books[0].ann,'Реплика: всё ещё.');
});


test('Высотка: у бесплатного романа нейтральная читалка, другие книги сохраняют режим фрагмента', async () => {
  const { renderReader }=await import('../site/content.js');
  const c=normalize(structuredClone(DEFAULT_CONTENT));
  const novel={id:'vysotka-01',url:'vysotka-01',slug:'roman-s-prozhivaniem',
    title:'Роман *с проживанием*',series:'Высотка',frag:'Пролог\nОпубликованный текст.',age:'16+',status:'writing'};
  for(const r of [renderReader(c,{},'',novel),renderReader({...c,books:[...c.books,novel]}, {},novel.slug)]){
    assert.match(r.title,/ — роман · /);
    assert.match(r.main,/<div class="lbl">Роман · 16\+<\/div>/);
    assert.match(r.main,/Вы дочитали доступный текст/);
    assert.match(r.main,/Продолжение <span class="it">следует<\/span>/);
    assert.match(r.main,/<h2>Пролог<\/h2><p>Опубликованный текст\.<\/p>/);
    assert.doesNotMatch(r.main,/Ознакомительный фрагмент|Конец фрагмента|Конец романа/);
  }
  for(const r of [renderReader(c,{},'',{...novel,title:'Другая история'}),renderReader(c,{},'',{...novel,series:'Другой цикл'}),renderReader({...c,houseOn:false},{},'',novel)]){
    assert.match(r.main,/Ознакомительный фрагмент/);
    assert.match(r.main,/Конец фрагмента/);
  }
});
