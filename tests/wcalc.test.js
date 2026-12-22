import test from 'node:test';
import assert from 'node:assert/strict';
import { countChars, charsFromDocsJson, charsFromDocxXml, recordProgress, charsAt, written, lastGain, pace, forecastDate, contestStatus, waitingStatus } from '../writer/js/wcalc.js';

test('знаки с пробелами без переносов строк', () => {
  assert.equal(countChars('Он ушёл.\nА я — нет.\n'), 18);
  assert.equal(countChars(''), 0);
});

test('Google Документ: вкладки-главы считаются отдельно и вместе', () => {
  const para = (t) => ({ paragraph: { elements: [{ textRun: { content: t } }] } });
  const doc = { tabs: [
    { tabProperties: { title: 'Глава 1' }, documentTab: { body: { content: [para('Привет, мир.\n'), para('Да.\n')] } } },
    { tabProperties: { title: 'Глава 2' }, documentTab: { body: { content: [para('Ещё\n')] } }, childTabs: [
      { tabProperties: { title: 'Глава 2.1' }, documentTab: { body: { content: [{ table: { tableRows: [{ tableCells: [{ content: [para('ab\n')] }] }] } }] } } },
    ] },
  ] };
  const r = charsFromDocsJson(doc);
  assert.deepEqual(r.tabs.map((t) => [t.title, t.chars]), [['Глава 1', 15], ['Глава 2', 3], ['Глава 2.1', 2]]);
  assert.equal(r.total, 20);
  // считаются только «Пролог», «Глава …», «Эпилог»; синопсис и заметки — нет
  const withNotes = { tabs: [{ tabProperties: { title: 'Синопсис' }, documentTab: { body: { content: [para('очень длинный синопсис\n')] } } }, { tabProperties: { title: 'Пролог' }, documentTab: { body: { content: [para('abc\n')] } } }, ...doc.tabs] };
  const r2 = charsFromDocsJson(withNotes);
  assert.equal(r2.total, 23); assert.equal(r2.tabs[0].counted, false); assert.equal(r2.tabs[1].counted, true);
  // глав нет, только промты и черновики — объём 0 (в рукопись ничего не идёт); «От автора» в объём не входит
  const drafts = { tabs: ['Каркас', 'Промт мой', 'Tab 4', 'Tab 5'].map((t) => ({ tabProperties: { title: t }, documentTab: { body: { content: [para('текст текст\n')] } } })) };
  assert.equal(charsFromDocsJson(drafts).total, 0);
  const withAuthor = { tabs: [...doc.tabs, { tabProperties: { title: 'От автора' }, documentTab: { body: { content: [para('спасибо\n')] } } }] };
  assert.equal(charsFromDocsJson(withAuthor).total, 20);
  assert.equal(charsFromDocsJson(withAuthor).tabs.at(-1).counted, true); // в списке глав «От автора» остаётся
  // обычный документ из одной вкладки — весь текст
  assert.equal(charsFromDocsJson({ tabs: [{ tabProperties: { title: 'Tab 1' }, documentTab: { body: { content: [para('abc\n')] } } }] }).total, 3);
  // старый документ без вкладок
  assert.equal(charsFromDocsJson({ title: 'X', body: { content: [para('abc\n')] } }).total, 3);
});

test('Word .docx: текст из <w:t>, сущности, табуляция', () => {
  const xml = '<w:body><w:p><w:r><w:t>Он сказал</w:t></w:r><w:r><w:t xml:space="preserve"> &quot;да&quot; &amp; ушёл</w:t></w:r></w:p><w:p><w:r><w:tab/><w:t>А</w:t></w:r></w:p></w:body>';
  assert.equal(charsFromDocxXml(xml), 'Он сказал "да" & ушёл'.length + 2);
});

test('история и прирост', () => {
  let h = {};
  h = recordProgress(h, '2026-10-01', 1000);
  h = recordProgress(h, '2026-10-03', 4000);
  h = recordProgress(h, '2026-10-05', 10000);
  assert.equal(charsAt(h, '2026-10-04'), 4000);
  assert.equal(written(h, '2026-10-05', 1), 0); // прошлое обновление — 03.10: прирост за 2 дня не «сегодня»
  assert.deepEqual(lastGain(h, '2026-10-05'), { date: '2026-10-03', gain: 6000 });
  assert.equal(written(recordProgress(h, '2026-10-06', 10500), '2026-10-06', 1), 500); // вчера была запись — считается
  assert.equal(written(h, '2026-10-06', 1), 0); // сегодня ещё не писала
  assert.equal(written(h, '2026-10-05', 7), 9000); // за неделю от первой записи
  assert.equal(written({ '2026-10-05': 50000 }, '2026-10-05', 1), 0); // первая запись — не «написано сегодня»
  assert.equal(pace(h, '2026-10-05', 14), 9000 / 4);
  assert.equal(forecastDate(h, '2026-10-05', 19000, 14), '2026-10-09');
  assert.equal(forecastDate(h, '2026-10-05', 5000), '2026-10-05');
  assert.equal(forecastDate({ '2026-10-05': 1 }, '2026-10-05', 5000), null);
});

test('конкурс: дни до конца, сколько писать в день, успеваю ли', () => {
  const book = { history: { '2026-10-01': 100000, '2026-10-05': 140000 } }; // 10 000 зн./день
  const c = { end: '2026-10-25', minChars: 300000 };
  const s = contestStatus(c, book, '2026-10-05');
  assert.equal(s.daysLeft, 20);
  assert.equal(s.need, 160000);
  assert.equal(s.perDay, 8000);
  assert.equal(s.forecast, '2026-10-21');
  assert.equal(s.onTrack, true);
  assert.equal(contestStatus({ ...c, end: '2026-10-15' }, book, '2026-10-05').onTrack, false);
  assert.equal(contestStatus(c, null, '2026-10-05').daysLeft, 20);
  assert.equal(contestStatus({ end: '2026-10-01' }, null, '2026-10-05').ended, true);
});

test('жду ответа: просрочка', () => {
  assert.deepEqual(waitingStatus({ since: '2026-09-20', remindDays: 14 }, '2026-10-05'), { days: 15, overdue: true });
  assert.equal(waitingStatus({ since: '2026-09-20', remindDays: 14, done: true }, '2026-10-05').overdue, false);
  assert.equal(waitingStatus({ since: '2026-10-01' }, '2026-10-05').overdue, false);
});

test('написано сегодня — от начала дня; вкладка «От автора» считается', async () => {
  const { writtenToday, isBookTab } = await import('../writer/js/wcalc.js');
  assert.equal(writtenToday({ chars: 12000, dayStart: { date: '2026-10-07', chars: 10500 }, history: { '2026-10-01': 5000 } }, '2026-10-07'), 1500);
  assert.equal(writtenToday({ chars: 12000, dayStart: { date: '2026-10-06', chars: 10500 }, history: { '2026-10-06': 10500, '2026-10-07': 12000 } }, '2026-10-07'), 1500); // старое начало дня — по истории
  assert.ok(isBookTab('От автора')); assert.ok(isBookTab('Эпилог')); assert.ok(isBookTab('Глава 12. Гроза')); assert.ok(!isBookTab('Синопсис'));
});

test('написано за 7 дней — от начала недели', async () => {
  const { writtenWeek } = await import('../writer/js/wcalc.js');
  assert.equal(writtenWeek({ chars: 20000, weekStart: { date: '2026-10-07', chars: 12000 }, history: { '2026-10-07': 20000 } }, '2026-10-07'), 8000);
  assert.equal(writtenWeek({ chars: 20000, history: { '2026-09-30': 15000, '2026-10-07': 20000 } }, '2026-10-07'), 5000); // без версий — по истории
});

test('выкладка глав: старое поле, площадки, отложенная публикация', async () => {
  const { pubMap, pubState, chapterOutDates, plannedPubs, pubPlatforms } = await import('../writer/js/wcalc.js');
  const b = { platforms: ['Литмаркет', 'Литнет'], published: { 'Глава 1': '2026-10-01' }, pub: { 'Глава 2': { 'Литнет': { date: '2026-10-10', planned: true }, 'Литмаркет': { date: '2026-10-05' } }, 'Глава 1': { 'Литмаркет': { date: '2026-10-02' } } } };
  const m = pubMap(b);
  assert.deepEqual(Object.keys(m['Глава 1']).sort(), ['Литмаркет', 'Литнет']);
  assert.equal(pubState(m['Глава 2']['Литнет'], '2026-10-07'), 'wait');
  assert.equal(pubState(m['Глава 2']['Литнет'], '2026-10-10'), 'done');
  assert.deepEqual(chapterOutDates(b, '2026-10-07'), { 'Глава 1': '2026-10-01', 'Глава 2': '2026-10-05' });
  assert.deepEqual(plannedPubs(b, '2026-10-07'), [{ ch: 'Глава 2', pf: 'Литнет', date: '2026-10-10' }]);
  assert.deepEqual(plannedPubs(b, '2026-10-10'), []);
  assert.deepEqual(pubPlatforms(b), ['Литнет', 'Литмаркет']);
  // снятая отметка (null) убирает и старую
  assert.equal(pubMap({ published: { 'Глава 1': '2026-10-01' }, pub: { 'Глава 1': { 'Литнет': null } } })['Глава 1'], undefined);
});

test('график выкладки: пн/ср/пт, «выложить до» и следующая глава считаются сами', async () => {
  const { scheduleDates, bookSchedule } = await import('../writer/js/wcalc.js');
  // 2026-10-05 — понедельник
  assert.deepEqual(scheduleDates('2026-10-05', [1, 3, 5], '2026-10-05', 4), ['2026-10-05', '2026-10-07', '2026-10-09', '2026-10-12']);
  const tabs = ['Пролог', 'Глава 1', 'Глава 2', 'Глава 3'].map((title) => ({ title, chars: 10000 }));
  const b = { platforms: ['Литнет'], tabs, chars: 40000, planChapters: 6, publishStart: '2026-10-05', pubDays: [1, 3, 5],
    pub: { 'Пролог': { 'Литнет': { date: '2026-10-05' } }, 'Глава 1': { 'Литнет': { date: '2026-10-09', planned: true } } } };
  const s = bookSchedule(b, '2026-10-07');
  // ср 07.10 не закрыта (ничего не выходило после пн) → напоминание о Главе 2
  assert.deepEqual(s.next, { date: '2026-10-07', ch: 'Глава 2', pf: 'Литнет' });
  // осталось 5 номерных глав: пролог считается отдельно, 09.10 занята таймером
  assert.equal(s.remaining, 5); assert.equal(s.untilAuto, '2026-10-19');
  // выложила в ср заранее во вторник — среда закрыта
  const b2 = { ...b, pub: { ...b.pub, 'Глава 2': { 'Литнет': { date: '2026-10-06' } } } };
  assert.equal(bookSchedule(b2, '2026-10-07').next.date, '2026-10-12');
  // ручная дата важнее
  assert.equal(bookSchedule({ ...b, publishUntil: '2026-12-01' }, '2026-10-07').until, '2026-12-01');
  // без плана глав «до» не считается
  assert.equal(bookSchedule({ ...b, planChapters: null }, '2026-10-07').untilAuto, null);
});

test('отложить главы по графику: каждой свой день, занятые дни пропускаются', async () => {
  const { planBySchedule } = await import('../writer/js/wcalc.js');
  const tabs = ['Глава 12', 'Глава 13', 'Глава 14', 'Глава 15'].map((title) => ({ title, chars: 1 }));
  const b = { platforms: ['Литнет'], tabs, publishStart: '2026-09-01', pubDays: [1, 3, 5], pub: { 'Глава 12': { 'Литнет': { date: '2026-10-09', planned: true } } } };
  // пт 09.10 занята Главой 12 → 13-я на пн 12.10, 14-я на ср 14.10, 15-я на пт 16.10
  assert.deepEqual(planBySchedule(b, ['Глава 15', 'Глава 13', 'Глава 14'], '2026-10-08', 'Литнет'), [
    { ch: 'Глава 13', date: '2026-10-12' }, { ch: 'Глава 14', date: '2026-10-14' }, { ch: 'Глава 15', date: '2026-10-16' }]);
  // перепланировать саму Главу 12 — её день свободен для неё
  assert.equal(planBySchedule(b, ['Глава 12', 'Глава 13'], '2026-10-08', 'Литнет')[0].date, '2026-10-09');
});

test('написано за месяц: история началась в этом месяце — по версиям файла, не меньше сегодняшнего', async () => {
  const { writtenMonth } = await import('../writer/js/wcalc.js');
  const t = '2026-10-07';
  assert.equal(writtenMonth({ chars: 300000, history: { '2026-09-28': 250000, [t]: 300000 } }, t), 50000);
  assert.equal(writtenMonth({ chars: 300000, history: { [t]: 300000 }, monthStart: { date: t, chars: 240000 } }, t), 60000);
  assert.equal(writtenMonth({ chars: 300000, history: { [t]: 300000 }, dayStart: { date: t, chars: 261225 } }, t), 38775);
});

test('цели: главы к сроку считаются по отметкам (выложила / на таймере); своя цель — отметки', async () => {
  const { goalStatus, goalDaysLeft, dailyWritten } = await import('../writer/js/wcalc.js');
  const t = '2026-10-07';
  const tabs = Array.from({ length: 19 }, (_, i) => ({ title: 'Глава ' + (i + 1), chars: 16000 }));
  const pub = {};
  for (let i = 1; i <= 11; i++) pub['Глава ' + i] = { 'Литнет': { date: '2000-01-01', past: true } };
  pub['Глава 12'] = { 'Литнет': { date: t, at: t } };
  const book = { platforms: ['Литнет'], tabs, chars: 304000, planChapters: 25, pub, history: { '2026-10-06': 290000, [t]: 304000 }, dayStart: { date: t, chars: 290000 } };
  const g = { type: 'finish', bookId: 'b', deadline: '2026-10-15', perDay: 1 };
  assert.equal(goalDaysLeft(g, t), 9);
  let s = goalStatus(g, book, t);
  assert.equal(s.left, 13); assert.equal(s.todayCh, 1); assert.equal(s.doneToday, true);
  assert.ok(Math.abs(s.needPerDay - 13 / 9) < 1e-9); // по главе в день к 15.10 не успеть
  // главу 13 поставила на таймер сегодня — засчитывается сегодня
  s = goalStatus({ ...g, perDay: 2 }, { ...book, pub: { ...pub, 'Глава 13': { 'Литнет': { date: '2026-10-09', planned: true, at: t } } } }, t);
  assert.equal(s.todayCh, 2); assert.equal(s.doneToday, true);
  // глава с таймера вышла сегодня (на таймер ставила вчера) — сегодня не засчитывается
  const pubT = { ...pub, 'Глава 12': { 'Литнет': { date: t, planned: true, at: '2026-10-06' } } };
  s = goalStatus(g, { ...book, pub: pubT }, t);
  assert.equal(s.todayCh, 0); assert.equal(s.doneToday, false);
  // та же глава отмечена сегодня ещё на одной площадке или заново — всё равно день первой отметки
  s = goalStatus(g, { ...book, platforms: ['Литнет', 'Литмаркет'], pub: { ...pub, 'Глава 12': { 'Литнет': { date: t, at: t }, 'Литмаркет': { date: '2026-10-07', planned: true, at: '2026-10-05' } } } }, t);
  assert.equal(s.todayCh, 0);
  // ничего не отметила
  s = goalStatus(g, { ...book, pub: { 'Глава 1': { 'Литнет': { date: '2000-01-01', past: true } } } }, t);
  assert.equal(s.doneToday, false); assert.equal(s.needToday, 1);
  assert.equal(goalDaysLeft({ ...g, days: [1, 2, 3, 4, 5] }, t), 7);
  assert.equal(goalStatus({ type: 'custom', checks: { [t]: true } }, null, t).doneToday, true);
  assert.deepEqual(dailyWritten(book, '2026-10-06', t, t).map((x) => [x.value, x.known]), [[0, false], [14000, true]]);
});

test('авторские листы: формат и ввод', async () => {
  const { alNum, fromAl } = await import('../writer/js/wcalc.js');
  assert.equal(alNum(299743), '7,5'); assert.equal(alNum(38764), '0,97'); assert.equal(alNum(400000), '10');
  assert.equal(alNum(0), '0'); assert.equal(alNum(100), '< 0,01'); assert.equal(alNum(16000), '0,4');
  assert.equal(fromAl('7,5'), 300000); assert.equal(fromAl(''), null);
});

test('конкурс из текста условий: название, даты, объём, площадка', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const t = `Литературный конкурс «Второе дыхание»
Приём работ с 15 октября по 30 ноября 2026 года. Итоги — 20 декабря.
Объём произведения — от 6 до 12 а.л. Произведение должно быть новым.`;
  const { volNote, ...r } = parseContest(t, 'https://litnet.com/ru/contest/123', '2026-10-10');
  assert.ok(volNote.includes('от 6 до 12 а.л.'));
  assert.deepEqual(r, { platform: 'Литнет', name: 'Второе дыхание', results: '2026-12-20', start: '2026-10-15', end: '2026-11-30', unit: 'al', minChars: 240000, maxChars: 480000 });
  const r2 = parseContest('Конкурс "Тёмная сторона". Последний день подачи: 01.12.2026. Объём не менее 200 000 знаков с пробелами.', '', '2026-10-10');
  assert.equal(r2.name, 'Тёмная сторона');
  assert.equal(r2.end, '2026-12-01');
  assert.deepEqual([r2.unit, r2.minChars, r2.maxChars], ['chars', 200000, undefined]);
  const r3 = parseContest('Конкурс «Зимняя сказка» на Author.Today, до 15 января. Объём до 120 тыс. знаков', '', '2026-11-20');
  assert.deepEqual([r3.platform, r3.end, r3.maxChars, r3.unit], ['Author.Today', '2027-01-15', 120000, 'chars']);
});

test('конкурс: условия как на странице Литнета (диапазон чисел, итоги, жанры, почта)', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const t = `Правила конкурса
Срок приема работ
31.07.2026 - 31.10.2026
Оглашение результатов
До 30.11.2026
Размер книги
От 30 000 знаков
Жанры
Все жанры
Вы когда-нибудь воображали...
«Литнет», издательство Cherry Books, а также городское медиа Time Out запускает конкурс романов «Второе дыхание» — истории о тех, кому судьба дала еще один шанс.
Вопросы — на contest@litnet.com.`;
  const r = parseContest(t, '', '2026-10-10');
  assert.equal(r.name, 'Второе дыхание');
  assert.deepEqual([r.start, r.end, r.results], ['2026-07-31', '2026-10-31', '2026-11-30']);
  assert.deepEqual([r.unit, r.minChars], ['chars', 30000]);
  assert.equal(r.genres, 'Все жанры');
  assert.deepEqual(r.emails, ['contest@litnet.com']);
  assert.equal(r.platform, 'Литнет');
});

test('конкурс: сокращённые месяцы, правила выкладки — не объём, имя файла, первые главы', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const t = `Литнет
Книги
Второе дыхание
Конкурс на лучший роман о втором шансе
Срок приема работ
31 июл. 2026 - 31 окт. 2026
Оглашение результатов
До 30 нояб. 2026
Размер книги
От 30 000 знаков
Новые главы выкладывайте регулярно, до 100 000 знаков в неделю.
Отправьте первые три главы и синопсис в формате docx. Файл назовите так: ВторойШанс_Фамилия_Название.`;
  const r = parseContest(t, 'https://litnet.com/ru/contests/vtoroe-dyhanie-c150', '2026-10-10');
  assert.equal(r.name, 'Второе дыхание');
  assert.deepEqual([r.start, r.end, r.results], ['2026-07-31', '2026-10-31', '2026-11-30']);
  assert.deepEqual([r.unit, r.minChars, r.maxChars], ['chars', 30000, undefined]);
  assert.equal(r.fileTpl, 'ВторойШанс_Фамилия_Название');
  assert.equal(r.chapters, 3);
  assert.deepEqual(r.formats, ['docx']);
  const r2 = parseContest('Объём на момент подачи — не менее 30 000 знаков, к окончанию приёма работ — не менее 6 а.л.', '', '2026-10-10');
  assert.deepEqual([r2.unit, r2.minChars, r2.startChars], ['al', 240000, 30000]);
});

test('конкурс: отдельная ссылка подачи не путается со страницей конкурса и почтой', async () => {
  const { parseContest, contestSubmissionUrl } = await import('../writer/js/wcalc.js');
  const page = 'https://litnet.com/ru/contests/vtoroe-dyhanie-c150';
  const form = 'https://forms.yandex.ru/u/123456/';
  const t = `Конкурс «Второе дыхание»
Правила на ${page}
Для участия заполните форму заявки: ${form}
Рукопись направить на contests@litnet.com.`;
  const r = parseContest(t, page, '2026-10-10');
  assert.equal(r.submissionUrl, form);
  assert.equal(contestSubmissionUrl({ ...r, conditions: t, url: page }), form);
  assert.deepEqual(r.emails, ['contests@litnet.com']);
  assert.equal(contestSubmissionUrl({ conditions: t, url: page }), form);
  assert.equal(contestSubmissionUrl({ conditions: `Условия на ${page}`, url: page }), '');
  assert.equal(contestSubmissionUrl({ submissionUrl: 'javascript:alert(1)' }), '');
});

test('Второе дыхание: у старой карточки есть форма из официальных правил', async () => {
  const { contestSubmissionUrl } = await import('../writer/js/wcalc.js');
  const oldCard = {
    name: 'Второе дыхание',
    platform: 'Литнет',
    url: 'https://litnet.com/ru/contests/vtoroe-dyhanie-c151/rules',
    conditions: 'Срок приема работ 31.07.2026 - 31.10.2026. Минимум 30 000 знаков. Почта contests@litnet.com.'
  };
  assert.equal(contestSubmissionUrl(oldCard), 'https://forms.yandex.ru/cloud/6a6c97e2493639819da47b88/');
  assert.equal(contestSubmissionUrl({ ...oldCard, submissionUrl: 'https://example.com/submit' }), 'https://example.com/submit');
  assert.equal(contestSubmissionUrl({ ...oldCard, name: 'Другой конкурс', url: 'https://litnet.com/ru/contests/other/rules' }), '');
});

test('конкурс: материалы для почты определяются по инструкции рядом с адресом', async () => {
  const { contestEmailPurpose } = await import('../writer/js/wcalc.js');
  const email = 'contests@litnet.com';
  // Официальные правила: в заявке — текст, отдельным письмом — синопсис.
  const synopsis = {
    name: 'Другой конкурс', platform: 'Литнет',
    conditions: 'В заявке предоставьте файл с полным текстом произведения.\nПрикрепить синопсис и отправить его на почту contests@litnet.com.'
  };
  assert.equal(contestEmailPurpose(synopsis, email), 'Синопсис');
  assert.equal(contestEmailPurpose({ conditions: 'Рукопись — через форму, а синопсис на почту contests@litnet.com.' }, email), 'Синопсис');
  assert.equal(contestEmailPurpose({ conditions: 'Отправить на адрес editor@example.ru рукопись и синопсис.' }, 'editor@example.ru'), 'Рукопись и синопсис');
  assert.equal(contestEmailPurpose({ conditions: 'Полный текст книги прислать на editor@example.ru.' }, 'editor@example.ru'), 'Текст книги');
  assert.equal(contestEmailPurpose({ conditions: 'Синопсис: editor@example.ru' }, 'editor@example.ru'), 'Синопсис');
  assert.equal(contestEmailPurpose({ conditions: 'За уточнениями обращайтесь на questions@example.ru.' }, 'questions@example.ru'), '');
  assert.equal(contestEmailPurpose({ conditions: 'По всем вопросам: contests@litnet.com.' }, email), '');
  // В старой записи сохранена лишь краткая страница, но конкурсные правила известны.
  const old = { name: 'Второе дыхание', platform: 'Литнет', conditions: 'Сроки конкурса. Вопросы: contests@litnet.com.' };
  assert.equal(contestEmailPurpose(old, email), 'Синопсис');
});

test('календарь конкурсов: список из поста — по абзацам, месяц без дат — примерно', async () => {
  const { parseContestList } = await import('../writer/js/wcalc.js');
  const r = parseContestList(`Календарь конкурсов на год

«Зимняя сказка» — приём работ с 10 января по 10 марта, итоги 10 апреля.

«История его служанки» — приём до 27 октября 2026, итоги до 27 ноября.

Конкурс «Летний роман» стартует в июне.`, '2026-10-11');
  assert.deepEqual(r.map((x) => [x.name, x.start || '', x.end, x.results || '', !!x.approx]), [
    ['Зимняя сказка', '2027-01-10', '2027-03-10', '2027-04-10', false],
    ['История его служанки', '', '2026-10-27', '2026-11-27', false],
    ['Летний роман', '2027-06-01', '2027-06-30', '', true],
  ]);
});

test('конкурс для новых книг: завершённая не подходит, в процессе — сколько до подачи', async () => {
  const { parseContest, contestFit } = await import('../writer/js/wcalc.js');
  const r = parseContest('«Второе дыхание»\nСрок приема работ\n31 июл. 2026 - 31 окт. 2026\nПринимаются только новые произведения: первая глава опубликована не ранее 31.07.2026.\nРазмер книги\nОт 30 000 знаков', '', '2026-10-11');
  assert.equal(r.newOnly, true);
  assert.equal(r.newSince, '2026-07-31');
  const x = { ...r };
  // начата раньше даты из условий — не подходит
  assert.equal(contestFit(x, { status: 'progress', chars: 50000, publishStart: '2026-05-01' }, '2026-10-11').out, true);
  // пишу: до минимума / минимум есть, но книга не закончена — подавать нельзя
  const f = contestFit(x, { status: 'progress', chars: 12000, publishStart: '2026-09-01' }, '2026-10-11');
  assert.deepEqual([f.ok, f.need, f.writing], [false, 18000, true]);
  const w = contestFit(x, { status: 'progress', chars: 327253 }, '2026-10-11');
  assert.deepEqual([w.ok, w.ready, w.writing], [null, undefined, true]);
  // завершена — можно подавать
  assert.equal(contestFit(x, { status: 'done', chars: 327253 }, '2026-10-11').ready, true);
});

test('завершённая книга: для читателя — в день выхода последней главы или «От автора»', async () => {
  const { releaseDate } = await import('../writer/js/wcalc.js');
  const b = { status: 'done', finishedAt: '2026-10-26', platforms: ['Литнет'], pub: { 'Глава 30': { Литнет: { date: '2026-11-07', planned: true } }, 'От автора': { Литнет: { date: '2026-11-09', planned: true } }, 'Глава 1': { Литнет: { date: '2020-01-01', past: true } } } };
  assert.equal(releaseDate(b), '2026-11-09');
  assert.equal(releaseDate({ ...b, pub: {} }), '2026-10-26');
});

test('прирост по версиям: в Документе с промтами считается только рукопись', async () => {
  const { manuscriptCounter } = await import('../writer/js/wcalc.js');
  const para = (t) => ({ paragraph: { elements: [{ textRun: { content: t + '\n' } }] } });
  const tab = (title, lines) => ({ tabProperties: { title }, documentTab: { body: { content: lines.map(para) } } });
  const doc = { tabs: [tab('Каркас', ['Глава 1', 'Глава 2']), tab('Промт', ['Мы пишем главу 3', 'Тон тревожный']), tab('Глава 1', ['Глава 1', 'Софа шла по тропе.']), tab('Глава 2', ['Глава 2', 'Артём молчал.']), tab('Глава 3', ['Глава 3', 'Медведица смотрела.'])] };
  const count = manuscriptCounter(doc);
  // так Google отдаёт текст: перед каждой вкладкой — строка с её названием
  const now = '﻿Каркас\r\nГлава 1\r\nГлава 2\r\nПромт\r\nМы пишем главу 3\r\nТон тревожный\r\nГлава 1\r\nГлава 1\r\nСофа шла по тропе.\r\nГлава 2\r\nГлава 2\r\nАртём молчал.\r\nГлава 3\r\nГлава 3\r\nМедведица смотрела.\r\n';
  // раньше: глава 3 писалась черновиком во вкладке с промтом, вкладки «Глава 3» ещё не было
  const old = '﻿Каркас\r\nГлава 1\r\nГлава 2\r\nПромт\r\nМы пишем главу 3\r\nГлава 3\r\nМедведица смотрела.\r\nГлава 1\r\nГлава 1\r\nСофа шла по тропе.\r\nГлава 2\r\nГлава 2\r\nАртём молчал.\r\n';
  const ms = (...l) => l.join('').length;
  assert.equal(count(now).titles, ms('Глава 1', 'Софа шла по тропе.', 'Глава 2', 'Артём молчал.', 'Глава 3', 'Медведица смотрела.'));
  assert.equal(count(old).titles, ms('Глава 1', 'Софа шла по тропе.', 'Глава 2', 'Артём молчал.'));
  // если в старой версии нет строк-названий вкладок — прирост считается по заголовкам глав (тоже без черновика в промте)
  const { gainOf } = await import('../writer/js/wcalc.js');
  const bare = '\uFEFFГлава 1\r\nГлава 2\r\nМы пишем главу 3\r\nТон тревожный\r\nГлава 3\r\nМедведица смотрела.\r\nГлава 1\r\nСофа шла по тропе.\r\nГлава 2\r\nАртём молчал.\r\n';
  const g = gainOf(count(now), count(bare));
  assert.equal(g.mode, 'по заголовкам глав');
  assert.equal(g.gain, ms('Глава 3', 'Медведица смотрела.'));
});

test('конкурс: жанры — до конца предложения', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const r = parseContest('Жанры: любовное фэнтези, темный триллер. Принимаются только новые произведения.', '', '2026-10-19');
  assert.equal(r.genres, 'любовное фэнтези, темный триллер');
});

test('конкурс после приёма: ждём итоги → отметить итоги → архив', async () => {
  const { contestPhase } = await import('../writer/js/wcalc.js');
  const x = { end: '2026-10-31', results: '2026-11-30', bookIds: ['a', 'b'], sentBooks: { a: '2026-10-19' } };
  assert.equal(contestPhase(x, '2026-10-20'), 'open');
  assert.equal(contestPhase(x, '2026-11-05'), 'wait');
  assert.equal(contestPhase(x, '2026-12-01'), 'results');
  assert.equal(contestPhase({ ...x, outcome: { a: 'short' } }, '2026-12-01'), 'past');
  assert.equal(contestPhase({ ...x, sentBooks: {} }, '2026-11-05'), 'past'); // не подавала — сразу в архив
  assert.equal(contestPhase({ ...x, results: '' }, '2026-11-05'), 'results');
});

test('конкурс: кнопка «Участвовать» над сроком приёма — не название', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const t = 'Литнет\nКонкурсы\nТемное притяжение\nКонкурс на лучший темный роман\nУчаствовать\nСрок приема работ\n1 нояб. 2026 - 31 янв. 2027';
  assert.equal(parseContest(t, 'https://litnet.com/ru/contests/x-c1', '2026-10-20').name, 'Темное притяжение');
});

test('конкурс: название по адресу страницы и не фраза с двоеточием', async () => {
  const { parseContest } = await import('../writer/js/wcalc.js');
  const t = 'Литнет\nТемное притяжение\nКонкурс любовного триллера\n2 победителя получат: выплаты 90 тыс. руб., рекламную поддержку, шанс издания в Эксмо\nУчаствовать\nСрок приема работ\n1 нояб. 2026 - 31 янв. 2027';
  assert.equal(parseContest(t, 'https://litnet.com/ru/contests/temnoe-prityazhenie-c212', '2026-10-20').name, 'Темное притяжение');
  assert.equal(parseContest(t, '', '2026-10-20').name, 'Темное притяжение'); // и без адреса: подзаголовок «Конкурс …» и фраза с двоеточием пропускаются
});

test('страница конкурса: без служебных строк загрузки, меню сайта и счётчиков', async () => {
  const { cleanContestText, rawContestText, parseContest } = await import('../writer/js/wcalc.js');
  const raw = 'Title: Литературный конкурс: Темное притяжение\n\nURL Source: https://litnet.com/ru/contests/temnoe-prityazhenie-c154/rules\n\nMarkdown Content:\nЖанры и подборки\n\nКонкурсы\n\nБлоги\n\nМоя библиотека\n\n104 дня до конца приема работ!\n\n110\n\nТемное притяжение\n\nКонкурс на лучший роман в жанре темной романтики\n\n[Участвовать](https://litnet.com/x)\n\nСрок приема работ\n\n19 окт. 2026 - 31 янв. 2027\n\nРазмер книги\n\nОт 30 000 знаков\n\n* Принимаются только новые книги\n\nО проекте\n\nПользовательское соглашение';
  assert.ok(rawContestText(raw));
  const t = cleanContestText(raw);
  assert.equal(t.split('\n')[0], 'Темное притяжение');
  assert.ok(!/Title|URL Source|Markdown|Моя библиотека|Блоги|^110$|до конца приема|Участвовать|О проекте/m.test(t), t);
  assert.ok(/— Принимаются только новые книги/.test(t));
  const r = parseContest(t, 'https://litnet.com/ru/contests/temnoe-prityazhenie-c154/rules', '2026-10-20');
  assert.equal(r.name, 'Темное притяжение');
  assert.equal(r.end, '2027-01-31');
});
