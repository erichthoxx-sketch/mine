import test from 'node:test';
import assert from 'node:assert/strict';
import { launchChecklist } from '../writer/js/launchlist.js';

test('запуск книги: пункты отмечаются сами, следующий шаг — первый несделанный', () => {
  const book = { id: 'b1', title: 'Развод для черной вдовы', publishStart: '2026-11-09', direct: { link: 'https://litnet.com/ru/book/x', spoilers: [] }, svc: { annotation: 'Аннотация' }, legend: { idea: { logline: 'Крючок' } }, siteFragUpto: 'Глава 3' };
  const site = { books: [{ title: 'Развод *для черной вдовы*', frag: 'текст' }] };
  const L = launchChecklist({ book, site, settings: { litTag: { code: 'a', at: '2026-11-10', until: '2026-12-10' }, piracy: { at: '2026-11-12' } }, campaigns: [{ name: 'Директ: «Развод для черной вдовы»', start: '2026-11-10' }], contests: [], mailQueue: [], mailSent: [], piracy: [{ bookId: 'b1', status: 'new' }], today: '2026-11-12' });
  const by = Object.fromEntries(L.items.map((x) => [x.k, x.ok]));
  assert.deepEqual([by.plan, by.link, by.texts, by.site, by.frag, by.mail, by.tag, by.ads, by.pir], [true, true, true, true, true, false, true, true, false]);
  assert.equal(L.next.k, 'mail'); assert.equal(L.done, 7); assert.equal(L.total, 8);
  const empty = launchChecklist({ book: { id: 'b2', title: 'Новая' }, site: null, settings: {}, today: '2026-11-12' });
  assert.equal(empty.next.k, 'plan'); assert.equal(empty.items.find((x) => x.k === 'site').ok, null); // сайт ещё не загрузился — не считаем
});

test('календарь запуска: главы по дням, подписка, реклама, конкурсы, скидки', async () => {
  const { launchTimeline } = await import('../writer/js/launchlist.js');
  const b = { id: 'b', title: 'Развод для черной вдовы', subStart: '2026-11-25', pub: { 'Пролог': { 'Литнет': { date: '2026-11-09' } }, 'Глава 1': { 'Литнет': { date: '2026-11-09' } }, 'Глава 2': { 'Литнет': { date: '2026-11-16', planned: true } }, 'Глава 0': { 'Литнет': { date: '2026-01-01' } } } };
  const ev = launchTimeline({ book: b, today: '2026-11-13', campaigns: [{ name: 'Директ: «Развод для черной вдовы»', start: '2026-11-10', end: '2026-12-10' }], contests: [{ name: 'Дерзкие', end: '2026-11-30' }],
    days: [{ date: '2026-11-20', events: [{ type: 'discount', bookId: 'x', text: '-30 %' }, { type: 'discount', bookId: 'y' }] }], discountId: 'x' });
  assert.deepEqual(ev.map((e) => e.date + ' ' + e.kind), ['2026-11-09 chapter', '2026-11-10 ad', '2026-11-16 chapter', '2026-11-20 discount', '2026-11-25 sub', '2026-11-30 contest', '2026-12-10 ad']);
  assert.equal(ev[0].text, 'Пролог и Глава 1');
});

const row = (result, key) => result.items.find((x) => x.k === key);
const bookFixture = {
  id: 'one', title: 'Пример с проживанием', launchMode: 'litnet-first', cover: 'example.webp',
  direct: { link: 'https://litnet.com/ru/book/primer-b123', ads: [] },
  svc: { annotation: 'Пример аннотации' }, legend: { idea: { logline: 'Пример крючка' } },
  tabs: [{ title: 'Пролог' }, { title: 'Глава 1' }],
};
const today = '2027-01-03';

test('«Сначала Литнет» не требует сайт, фрагмент, рассылку, метку и рекламу и не влияет на другие книги', () => {
  const b = { ...bookFixture, pub: { 'Пролог': { 'Литнет': { date: '2027-01-02', planned: true } } } };
  const site = { books: [{ title: b.title, hidden: true, frag: 'черновик' }] };
  const L = launchChecklist({ book: b, site, today });
  assert.equal(L.mode, 'litnet-first');
  assert.equal(L.total, 5);
  assert.equal(L.done, 5);
  assert.equal(L.next, null);
  for (const k of ['site', 'frag', 'mail', 'ads', 'tag']) assert.equal(row(L, k).soft, true);
  assert.match(row(L, 'site').hint, /скрыта/);
  assert.match(row(L, 'frag').hint, /скрыта/);
  assert.match(row(L, 'plan').hint, /публикация не подтверждена/);
  const old = launchChecklist({ book: { ...b, id: 'two', launchMode: undefined }, site, today });
  assert.equal(old.mode, 'standard');
  assert.equal(old.next.k, 'site');
  assert.equal(row(old, 'site').soft, undefined);
});

test('пролог на другой площадке, новая книга без ссылки и дата в общих сроках не дают ложной готовности', () => {
  const b = { ...bookFixture, direct: { link: 'https://litnet.com/ru/author/fake' }, publishStart: '2027-01-02',
    pub: { 'Пролог': { 'Литгород': { date: '2027-01-02' } }, 'Глава 1': { 'Литнет': { date: '2027-01-06', planned: true } } } };
  const L = launchChecklist({ book: b, today });
  assert.equal(L.next.k, 'plan');
  assert.equal(row(L, 'plan').chapter, 'Пролог');
  assert.equal(row(L, 'link').ok, false);
  assert.match(row(L, 'site').hint, /проверяю/);
  assert.match(row(launchChecklist({ book: b, site: null, today }), 'site').hint, /не удалось/);
  assert.match(row(launchChecklist({ book: b, site: { books: [] }, today }), 'site').hint, /нет в каталоге/);
  const legacy = launchChecklist({ book: { ...bookFixture, published: { 'Пролог': '2027-01-02' } }, today });
  assert.match(row(legacy, 'plan').hint, /отмечена как выложенная 02.01/);
});

test('письмо в очереди, журнал с 0 отправок, неизвестность и подтверждённая отправка не смешиваются', () => {
  const subject = `Новая история: «${bookFixture.title}»`;
  const launch = (p) => row(launchChecklist({ book: bookFixture, today, ...p }), 'mail');
  assert.match(launch({}).hint, /нет подтверждения отправки/);
  assert.match(launch({ mailQueue: [{ subject, at: '2027-01-04T06:00:00Z' }] }).hint, /в очереди.*ещё не отправлено/);
  assert.match(launch({ mailQueue: [{ subject, at: '2027-01-02T06:00:00Z' }] }).hint, /отправка не подтверждена/);
  assert.equal(launch({ mailSent: [{ subject, at: '2027-01-02T06:00:00Z', n: 0 }] }).ok, false);
  assert.match(launch({ mailSent: [{ subject, at: '2027-01-02T06:00:00Z', n: 0 }] }).hint, /0 писем/);
  assert.match(launch({ mailSent: [{ subject, at: '2027-01-02T06:00:00Z', n: 11 }] }).hint, /есть запись об отправке 02\.01/);
  assert.equal(launch({ mailSent: [{ subject: 'Пример с происшествием', n: 2 }] }).ok, false);
});

test('календарь не приписывает таймер главам, отмеченным вручную в тот же день', async () => {
  const { launchTimeline } = await import('../writer/js/launchlist.js');
  const ev = launchTimeline({ book: { ...bookFixture, pub: {
    'Пролог': { 'Литнет': { date: '2027-01-02' } },
    'Глава 1': { 'Литгород': { date: '2027-01-02', planned: true } },
  } }, today });
  assert.deepEqual(ev.map((x) => [x.text, x.sub, x.planned]), [
    ['Пролог', 'Литнет', false], ['Глава 1', 'Литгород', true],
  ]);
});

test('плитка «Запуск» в карточке книги переключает только её режим и оставляет календарь и главу', async () => {
  // Чистый вход карточки и действие интерфейса; внешние хранилища и сессия не используются.
  const globals = ['location', 'localStorage', 'window', 'document', 'setInterval', 'setTimeout'];
  const original = Object.fromEntries(globals.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const memory = new Map(), writes = [];
  const originalSetInterval = globalThis.setInterval;
  try {
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { hostname: 'fixture.test' } });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (k) => memory.get(k) || null, setItem: (k, v) => memory.set(k, v),
    } });
    globalThis.window = { addEventListener() {} };
    globalThis.document = { addEventListener() {}, getElementById() { return {}; } };
    globalThis.setInterval = (...a) => originalSetInterval(...a).unref();
    globalThis.setTimeout = () => undefined;
    const { bookPage } = await import('../writer/js/views/books.js');
    const { acts } = await import('../js/ui.js');
    const p = { 'Пролог': { 'Литнет': { date: '2027-01-05', planned: true } } };
    const b = { ...bookFixture, launchMode: undefined, chars: 0, pub: p };
    const b2 = { id: 'two', title: 'Другая книга', chars: 0 };
    const data = { w_books: [b, b2], w_contests: [], w_ideas: [], w_goals: [], w_media: [], w_queue: [], w_blog: [], w_reviews: [], sales: [], books: [], days: [], campaigns: [] };
    const c = { wbooks: [b, b2], wbooksById: { [b.id]: b, [b2.id]: b2 }, settings: {}, data, incomeBooks: [], incomeById: {}, today, incomeIdOf: () => '' };
    const a = { ctx: () => c, store: { async patch(coll, id, fields) { writes.push([coll, id, fields]); Object.assign(c.wbooksById[id], fields); } } };
    acts['tile.open']({ key: 'book', k: 'launch' });
    assert.match(bookPage(a, b.id).html, /aria-pressed="true"[^>]+data-mode="standard"/);
    window.__app = a;
    await acts['wbook.launchMode']({ id: b.id, mode: 'litnet-first' });
    await acts['wbook.launchMode']({ id: b2.id, mode: 'bad-value' });
    delete window.__app; // не вызываем подключённые источники страницы
    const html = bookPage(a, b.id).html;
    assert.match(html, /aria-pressed="true"[^>]+data-mode="litnet-first"/);
    assert.match(html, /data-act="pub.mark"[^>]+data-ch="Пролог"/);
    assert.match(html, /<summary class="small">Дополнительно, если понадобится<\/summary>/);
    assert.match(html, /Календарь запуска/);
    assert.match(bookPage(a, b2.id).html, /aria-pressed="true"[^>]+data-mode="standard"/);
    assert.deepEqual(writes, [['w_books', b.id, { launchMode: 'litnet-first' }]]);
    assert.equal(b.pub, p);
  } finally {
    for (const [k, desc] of Object.entries(original)) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});
