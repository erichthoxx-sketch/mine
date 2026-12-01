import { ic, icx } from '../../../js/icons.js';
import { adBoard, adCtx, reportDue } from '../../../js/adroi.js';
import { esc, acts, forms, changes, openSheet, closeSheet, opt, toast, N, uid, ask, fold } from '../../../js/ui.js';
import { num, fmtDate, pct, plural } from '../../../js/format.js';
import { contestStatus, waitingStatus, forecastDate, bookSchedule, DOW, pubMap } from '../wcalc.js';
import { reminders } from './home.js';
import { widgetReminder } from './widgets.js';
import { linkTodos, addLinkedTask } from './links.js';
import { domainInfo, raffleTodo, utmTodo } from '../sitecheck.js';
import { siteNow } from './mysite.js';
import { mailQueue, mailSent } from './mail.js';
import { localParts } from '../../../js/mailcalc.js';
import { SITE_ADMIN } from '../../../js/sitepub.js';
import { litTagTodo } from '../../../js/littag.js';
import { piracyTodos } from '../piracy.js';
import { mkSummary } from './marketing.js';
import { goalsSection, goalTitle, goalToday, activeGoals } from './goals.js';
import { fetchPageText } from '../pagetext.js';
import { goalStatus, al, alNum, fromAl, contestVol, contestIn, contestOut, parseContest, contestBookIds, contestFit, contestSent, contestUnsent, contestPhase, OUTCOMES, cleanContestText, rawContestText, contestHasDiscussion, contestFileName, contestSubmissionUrl, contestEmailPurpose, goalMult, moveGoalDay, releaseDate } from '../wcalc.js';
import { addDays, addMonths, monthKey, npdDeadline, incomeSeries, sumSeries, budgetPlan } from '../../../js/calc.js';
import { npdStatusOf, npdAlert } from '../../../js/npd.js';
import { ownTasks, bookOfTask, moveOwnTask, tdText, addOwnTask } from '../../../js/tdtasks.js';
import { bookGuess } from '../ideacalc.js';
import { dayHistory, movedFrom } from '../dayhist.js';
import { parseQuick } from '../quickadd.js';
import { MONEY_RE } from '../todoist.js';
import { launchesOf, launchPlan, launchMilestones } from '../../../direct/js/launchcalc.js';
import { loadSite } from '../../../js/sitepub.js';
import { promoLinkTasks, activePromoLinks, promoSection, promoChannelName, directPromoHref } from '../promolinks.js';
import { rub, fmtMonth } from '../../../js/format.js';
import { EVENT_TYPES } from '../../../js/charts.js';
import { PLATFORMS, progressBlock, daysTxt } from './books.js';
import { startEvent, finishEvent, chapterEvent, removeEvent, syncFinish } from '../sync.js';

const app = () => window.__app;
const zn = (n) => al(n);
const CSTATUS = { plan: 'Собираюсь', in: 'Участвую', sent: 'Подала', done: 'Итоги' };

// ---------- Планер: неделя → дела на выбранный день → ближайшие две недели → разделы ----------
const MONG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const DOWF = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const dowI = (d) => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const dayName = (d, today) => {
  const n = dleft(d, today), base = `${DOWF[dowI(d)]}, ${Number(d.slice(8, 10))} ${MONG[Number(d.slice(5, 7)) - 1]}`;
  return n === 0 ? `Сегодня · ${base}` : n === 1 ? `Завтра · ${base}` : n === -1 ? `Вчера · ${base}` : base[0].toUpperCase() + base.slice(1);
};
const monday = (d) => addDays(d, -dowI(d));

// Все дела с датами в диапазоне [from, to]: выкладка глав по графику, отложенные главы, конкурсы, сроки книг, очередь, «жду ответа», «Доходы»
export function planItems(c, from, to) {
  const out = [], t = c.today, d = c.data;
  const add = (date, kind, title, sub, extra = {}) => { if (date && date >= from && date <= to) out.push({ date, kind, title, sub, ...extra }); };
  for (const b of c.wbooks) {
    const st0 = b.status || 'progress';
    // дописанная книга: глав по графику больше нет, но отложенные выходы глав и «От автора» — в Планере до последней
    if (st0 !== 'progress' && st0 !== 'done') continue;
    const s = bookSchedule(b, t), pm = pubMap(b), bt = esc(b.title);
    // отложенные главы (на всех площадках)
    for (const [ch, pfs] of Object.entries(pm)) for (const [pf, v] of Object.entries(pfs)) {
      if (!v?.date || v.past) continue;
      if (v.date > t) add(v.date, 'wait', `${icx('timer')} ${esc(ch)} — выйдет сама`, `${bt} · ${esc(pf)}`, { to: '/book/' + b.id });
      else if (v.date >= from) add(v.date, 'done', `✓ ${esc(ch)} — выложена`, `${bt} · ${esc(pf)}`, { to: '/book/' + b.id });
    }
    if (st0 === 'done') { const rd = releaseDate(b); if (rd && rd > t) add(rd, 'wait', `«${bt}» завершится для читателей`, 'выйдет последняя глава автоматически', { to: '/book/' + b.id }); continue; }
    // свободные дни графика: какую главу выкладывать
    s.free.forEach((date, i) => {
      const ch = s.queue[i];
      add(date, 'pub', `Выложить ${ch ? `«${esc(ch)}»` : 'новую главу'}`, `${bt} · ${esc(s.pf)}${ch ? '' : ' · глава ещё не написана'}`, { book: b.id, ch, pf: s.pf });
    });
    if (b.finishBy && !s.doneWriting) add(b.finishBy, 'book', `Дописать «${bt}»`, s.planCh ? `глав ${s.written} из ≈${s.planCh}` : '', { to: '/book/' + b.id });
    if (s.until && s.remaining !== 0) add(s.until, 'book', `Последняя глава «${bt}»`, b.publishUntil ? 'срок выкладки' : 'по графику', { to: '/book/' + b.id });
  }
  // конкурсы в Планере — только «Подать на конкурс» (и после приёма — отметить итоги); без счёта знаков и стартов
  for (const x of d.w_contests) {
    const ph = contestPhase(x, t);
    if (ph === 'results' || ph === 'wait') add(ph === 'results' ? t : x.results, 'contest', `Итоги «${esc(x.name)}» — чем закончилось?`, contestBookIds(x).filter((id) => id in contestSent(x) && !(x.outcome || {})[id]).map((id) => esc(c.wbooksById[id]?.title || '')).filter(Boolean).join(', '), { act: 'ct.goRes', id: x.id });
    if (x.status === 'done' || x.status === 'sent' || !x.end || x.end < t) continue;
    for (const y of contestUnsent(x).map((id) => c.wbooksById[id]).filter(Boolean)) {
      const f = contestFit(x, y, t);
      if (f.out) continue;
      // законченную книгу на конкурс «для новых» — подать сразу; остальное — за 3 дня до конца приёма
      const due = x.newOnly && f.ready ? t : addDays(x.end, -3) < t ? t : addDays(x.end, -3);
      if (x.newOnly && !f.ready && due > t) continue;
      add(due, 'contest', `Подать на конкурс «${esc(x.name)}»`, `«${esc(y.title)}» · приём до ${fmtDate(x.end)}${(x.emails || [])[0] ? ' · ' + esc(x.emails[0]) : ''}`, { to: '/marketing', bookId: y.id });
    }
  }
  for (const x of d.w_queue) if (!x.done && x.due) add(x.due < t ? t : x.due, 'queue', esc(x.title), `${x.due < t ? 'просрочено · ' : ''}${x.bookId && c.wbooksById[x.bookId] ? esc(c.wbooksById[x.bookId].title) : 'из очереди'}`, { act: 'queue.edit', id: x.id, bookId: x.bookId });
  for (const x of d.w_waiting) {
    if (x.done) continue;
    const remind = addDays(x.since, Number(x.remindDays) || 14), s = waitingStatus(x, t);
    add(remind < t ? t : remind, 'waitans', `Напомнить о себе: ${esc(x.who)}`, `${s.days} дн. без ответа${x.what ? ' · ' + esc(x.what.slice(0, 50)) : ''}`, { to: x.contactId ? '/link/' + x.contactId : '/links' });
  }
  for (const g of activeGoals(c)) if (g.deadline) add(g.deadline, 'goal', `Срок цели: ${esc(g.bookId && c.wbooksById[g.bookId] ? '«' + c.wbooksById[g.bookId].title + '»' : goalTitle(c, g))}`, '', { act: 'goal.edit', id: g.id, bookId: g.bookId });
  // заявка на приоритетные показы — на сегодня, пока актуально, и в день срока
  const wr = widgetReminder(c);
  if (wr) { add(t, 'money', esc(wr.title), esc(wr.sub), { to: wr.to }); if (wr.date !== t) add(wr.date, 'money', `Срок заявки на показы`, '19:00 МСК', { to: wr.to }); }
  for (const x of incomeItems(c, from, to)) add(x.date, x.kind || 'money', x.title, x.sub, { href: '../', ...(x.doneKey ? { doneKey: x.doneKey } : {}) });
  // Блог Литнет: дата — напоминание выложить вручную, а не автопубликация.
  for (const p of (d.w_blog || [])) {
    if (p.status === 'published' || !p.planDate) continue;
    add(p.planDate < t ? t : p.planDate, 'blog', `Выложить в блог: ${esc(p.title || 'Без названия')}`,
      p.bookId && c.wbooksById[p.bookId] ? esc(c.wbooksById[p.bookId].title) : 'Блог Литнет',
      { id:p.id, to:'/blog/' + p.id, bookId:p.bookId || '', dueRaw:p.planDate, section:'Маркетинг' });
  }
  // Мой сайт: продлить домен — за 2 месяца до конца оплаты, до продления висит на сегодня (в Todoist — с той же датой)
  const dm = domainInfo(c.settings, t);
  add(dm.due < t ? t : dm.due, 'waitans', `Продлить домен ${dm.name} до ${fmtDate(dm.till)}`, dm.late ? 'срок оплаты прошёл · Рег.ру' : 'Рег.ру → Домены и услуги → Продлить', { to: '/mysite', section: 'Сайт', dueRaw: dm.due });
  // Мой сайт: розыгрыш по пятницам (в админке сайта → «Розыгрыш»)
  const rf = typeof window !== 'undefined' ? raffleTodo(siteNow(), t) : null;
  if (rf) add(rf.date < t ? t : rf.date, 'waitans', 'Пятничный подарок: выбрать, кому', 'Админка сайта → Подарок', { href: SITE_ADMIN, id: 'raf-' + rf.date, section: 'Сайт', dueRaw: rf.date, description: SITE_ADMIN });
  // Директ: раз в неделю — «Разбор недели» (с понедельника, пока не нажала «Разобрала»; только если кампании идут)
  { const dd = c.settings.direct || {}, mon = addDays(t, -((new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7));
    if (dd.liveOn && dd.liveOn >= addDays(t, -8) && dd.weekDone !== mon) add(t, 'money', 'Разбор рекламы за неделю', t > mon ? 'с понедельника · Директ → «Разбор недели»: итог, узкое место, что поменять' : 'Директ → «Разбор недели»: итог, узкое место, что поменять', { href: '../direct/#/week', id: 'dweek-' + mon, section: 'Деньги и реклама', dueRaw: mon, doneKey: 'dweek-' + mon }); }
  // Пираты: новые копии книг и «сайт не ответил» (Маркетинг → Пираты; поиск идёт сам раз в сутки)
  for (const x of piracyTodos(c.data.w_piracy || [], t)) add(x.date, 'waitans', x.text, x.sub, { to: '/marketing/piracy', id: x.id, section: 'Дела', dueRaw: x.date });
  // Метка «Мой Литнет» (сайт + Директ): за 2 дня до конца срока — обновить одной кнопкой в Мастерской → Сайт (js/littag.js).
  // Пока общей метки не ставили — прежнее ежемесячное напоминание, но ведёт туда же.
  const lt = litTagTodo(c.settings, t);
  const ut = !c.settings.litTag && typeof window !== 'undefined' ? utmTodo(siteNow(), t) : null;
  if (lt) add(lt.date, 'waitans', lt.text, 'Мастерская → Сайт → «Новая метка»: сайт и Директ сразу', { to: '/site', id: 'littag-' + lt.until, section: 'Сайт', dueRaw: lt.date });
  else if (ut) add(ut.date < t ? t : ut.date, 'waitans', 'Поставить метку Литнета на сайт и в Директ', 'Мастерская → Сайт → «Новая метка»', { to: '/site', id: 'utm-' + ut.date, section: 'Сайт', dueRaw: ut.date });
  // Почта: отложенные письма подписчицам (отправит сам сервис писем; здесь — чтобы видеть в своём дне)
  // отложенные письма: впереди — «уйдёт», время прошло — сервис отправляет (Мастерская сама сверится), ушло — галочкой
  const sentIds = new Set(mailSent(c.settings).map((x) => x.id));
  for (const q of mailQueue(c.settings)) {
    if (sentIds.has(q.id)) continue;
    const p = localParts(q.at), due = Date.parse(q.at) <= Date.now();
    if (p.date >= t || due) add(due ? t : p.date, 'mk', due ? `Письмо подписчицам отправляется` : `Письмо подписчицам уйдёт в ${p.time}`, `«${esc(q.subject || 'Без темы')}» · ${due ? `по плану в ${p.time}` : 'отправится само'}`, { to: '/site/mail', id: 'mail-' + q.id });
  }
  // черновик письма о новом романе положила сама Мастерская (newbookmail.js) — напомнить проверить и отправить, пока письма нет в очереди
  for (const [bid, first] of Object.entries(c.settings.site?.autoDraft || {})) {
    const b = (c.wbooks || []).find((x) => x.id === bid), key = String(b?.title || '').toLowerCase().slice(0, 12);
    if (!b || first < t || [...mailQueue(c.settings), ...mailSent(c.settings)].some((m) => String(m.subject || '').toLowerCase().includes(key))) continue;
    add(t, 'mk', `Письмо о новом романе готово`, `«${esc(b.title)}» · первая глава ${first.slice(8, 10)}.${first.slice(5, 7)} — проверьте и отправьте или поставьте на этот день`, { to: '/site/letter', id: 'newmail-' + bid });
  }
  for (const x of mailSent(c.settings)) { const p = localParts(x.at); add(p.date, 'done', `✓ Письмо подписчицам отправлено в ${p.time}`, `«${esc(x.subject || 'Без темы')}» · ${x.n} ${plural(x.n, ['письмо', 'письма', 'писем'])}`, { to: '/site/mail' }); }
  // Связи: напоминания по контактам (просроченные — на сегодня)
  for (const x of linkTodos(c)) add(x.date < t ? t : x.date, 'waitans', esc(x.text), esc(x.name) + ((mf) => (mf ? ` · перенесено с ${mf.slice(8, 10)}.${mf.slice(5, 7)}` : ''))(movedFrom(c.settings.todoist?.moved, x.k, x.date)) + (x.date < t ? ' · просрочено' : ''), { to: '/link/' + x.linkId, linkId: x.linkId, todoK: x.k, section: x.section || 'Связи', ...(x.bookId ? { bookId: x.bookId } : {}), ...(x.detail ? { description: x.detail } : {}) });
  // свои задачи из Todoist (проекты «Книги» и «Мастерская»)
  for (const x of ownTasks(c.settings)) {
    if (!x.d) continue;
    const b = bookOfTask(x, c.wbooks);
    const mf = movedFrom(c.settings.todoist?.moved, x.id, x.d);
    add(x.d < t ? t : x.d, 'td', esc(tdText(x.t)), [b ? esc(b.title) : esc(x.s || x.p), mf ? `перенесено с ${mf.slice(8, 10)}.${mf.slice(5, 7)}` : '', x.d < t ? 'просрочено' : ''].filter(Boolean).join(' · '), { tdId: x.id });
  }
  // Маркетинг: подготовить материалы к старту выкладки и к рекламе
  for (const m of marketingNeeds(c)) add(m.date, 'mk', esc(m.title), esc(m.sub), { to: m.to });
  // запуск рекламы книги («Директ» → план): включить в день первой главы, сменить цель в старт подписки, итоги
  if (c.settings.direct?.firstLaunch || c.settings.direct?.launches || c.settings.directToken) {
    for (const L of launchesOf(c.settings, c.wbooks)) {
      const lp = launchPlan(L.cfg, { today: t, wbooks: c.wbooks, siteBooks: launchSite() });
      for (const x of launchMilestones(lp)) add(x.date, 'money', esc(x.title), esc(x.sub), { href: '../direct/', bookId: L.id });
    }
  }
  // UTM: дата задачи опережает истечение. Дата истечения остается отдельным пассивным событием.
  const utms = (d.w_promolinks || []).map(x => ({ ...x, book: x.bookId === 'profile' ? 'Профиль автора' : c.wbooksById[x.bookId]?.title || x.book || 'Книга' }));
  for (const x of promoLinkTasks(utms, t)) add(x.date, 'utm', esc(x.title), esc(x.sub), { to: x.to, href: x.href, id: x.id, doneKey: x.doneKey, book: x.bookId, dueRaw: x.due, expires: x.expires, channel: x.channel });
  for (const x of activePromoLinks(utms)) if (x.expires) add(x.expires, 'utm-expiry', promoChannelName(x) + ': заканчиваются новые привязки — «' + esc(x.book) + '»', esc(x.campaign || 'Мой Литнет') + ' · ссылка продолжает открываться', { to: directPromoHref(x) ? '' : promoSection(x), href: directPromoHref(x) });
  // Никаких общих «Посмотреть дела на выходные». Автовыкладка и сроки остаются в своих датах.
  // Отдельная подготовка заранее только там, где действительно нужна: UTM и осмысленные дедлайны.
  const ord = { goal: -1, mk: 5.5, pub: 0, blog: 0.5, wait: 1, done: 2, contest: 3, book: 4, queue: 5, waitans: 6, money: 7, td: 6.5, utm: 5.4, 'utm-expiry': 5.6, event: 8 };
  const done = c.settings.planDone || {};
  return out.filter((x) => !done[pkey(x)]).sort((x, y) => x.date.localeCompare(y.date) || ord[x.kind] - ord[y.kind]);
}
// Книги сайта (старт подписки) — для дат запуска рекламы; грузятся один раз в фоне
const lsite = { books: null, busy: false };
function launchSite() {
  if (!lsite.books && !lsite.busy) { lsite.busy = true; loadSite().then((x) => { lsite.books = x?.books || []; window.__app?.rerender?.(); }).catch(() => { lsite.books = []; }).finally(() => { lsite.busy = false; }); }
  return lsite.books || [];
}
// Важное из «Доходов» по датам: налог (до 28-го), цифры Rocket (с 20-го), старт и конец рекламы, события дней
// ключ дела для галочки «Сделано»: свой у переносимых дел, иначе — номер дела или дата + текст
export const pkey = (x) => x.doneKey || x.id || ('i-' + x.date + '-' + [...String(x.title || '')].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7).toString(36));
const mondayOf = (d) => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
function incomeItems(c, from, to) {
  const d = c.data, t = c.today, out = [];
  const add = (date, title, sub = '', kind = 'money') => { if (date >= from && date <= to) out.push({ date, title: esc(title), sub: esc(sub), kind }); };
  const mOf = (k) => (d.months || []).find((m) => m.id === k) || {};
  const rate = (Number(c.settings.taxRate) || 4) / 100;
  // налог: за каждый месяц с продажами — до 28-го следующего; неоплаченный просроченный — на сегодня
  for (let k = addMonths(monthKey(from), -3); k <= monthKey(to); k = addMonths(k, 1)) {
    if (mOf(k).taxPaid) continue;
    const end = addDays(addMonths(k, 1) + '-01', -1);
    const gross = sumSeries(incomeSeries(d.sales || [], [], k + '-01', end < t ? end : t), 'gross');
    if (!(gross > 0)) continue;
    const due = npdDeadline(k);
    if (k >= monthKey(t)) continue; // налог за текущий месяц — когда месяц закончится
    if (due < t) add(t, `Налог за ${fmtMonth(k)} — просрочен (был до ${fmtDate(due).slice(0, 5)})`, `≈ ${rub(gross * rate, 0)} · отметить «Оплачен» в «Доходах»`);
    else add(due, `Заплатить налог за ${fmtMonth(k)}`, `≈ ${rub(gross * rate, 0)} · до 28-го`);
  }
  // лимит НПД: превышен или будет превышен в этом / следующем месяце — на сегодня
  const na = npdAlert(npdStatusOf(d.sales || [], [], c.settings, t), t);
  if (na) add(t, na.title, na.sub);
  // Rocket: с 20-го записать цифры за прошлый месяц
  for (let k = monthKey(from); k <= monthKey(to); k = addMonths(k, 1)) {
    const prev = addMonths(k, -1);
    if (mOf(prev).rocketFee != null) continue;
    const had = (d.sales || []).some((x) => x.date.startsWith(prev));
    if (had) add(k + '-20' < t ? (k === monthKey(t) ? t : k + '-20') : k + '-20', `Записать цифры Rocket за ${fmtMonth(prev)}`, 'из кабинета Rocket');
  }
  // реклама: старт и конец кампаний; к концу — вывод по окупаемости (js/adroi.js, как в «Доходах»);
  // идёт неделю без отчёта о расходе — попросить у таргетолога (на сегодня)
  const board = Object.fromEntries(adBoard(d, c.settings, t, { days: 60 }).map((x) => [x.c.id, x])), due = [];
  for (const k of d.campaigns || []) {
    if (k.oneOff) continue;
    const x = board[k.id];
    if (k.start) add(k.start, `Старт рекламы «${k.name}»`);
    if (k.end) add(k.end, `Конец рекламы «${k.name}»`, x && x.v.kind !== 'wait' ? `${x.v.text}${x.v.est ? ' (расход — оценка)' : ''} — ${x.v.todo}` : 'решить, продлевать ли');
    if (x?.reportDue) due.push(k.name);
  }
  // отчёты о расходе (12.11.2026, её правило): если приложение видит, что отчёта нет, — одно дело на понедельник; не отмечено — переносится на следующие дни
  { const mon = mondayOf(t), key = 'reports-' + mon;
    const dueMon = (d.campaigns || []).filter((k) => reportDue(k, d.reports || [], mon)).map((k) => k.name);
    if (dueMon.length && !c.settings.planDone?.[key] && t >= from && t <= to) out.push({ date: t, kind: 'money', title: esc(`Попросить отчёты о расходе: ${dueMon.map((n) => `«${n}»`).join(', ')}`), sub: esc(`${t > mon ? 'с понедельника · ' : ''}расход за неделю — сообщение таргетолога вставить в «Доходах»: кампания → «Вставить отчёт»`), doneKey: key });
    // проблема появилась после понедельника — дело будет в следующий понедельник
    const next = addDays(mon, 7), late = due.filter((n) => !dueMon.includes(n));
    if (late.length && next >= from && next <= to) out.push({ date: next, kind: 'money', title: esc(`Попросить отчёты о расходе: ${late.map((n) => `«${n}»`).join(', ')}`), sub: esc('расход за неделю — сообщение таргетолога вставить в «Доходах»'), doneKey: 'reports-' + next }); }
  // выгрузка Литнета старше 3 дней — доход, реклама и цели считаются по старым цифрам
  const de = adCtx(d, c.settings, t).dataEnd;
  if ((d.sales || []).length && de < addDays(t, -3)) add(t, 'Загрузить выгрузку Литнета', `данные только по ${fmtDate(de).slice(0, 5)} · «Доходы» → «Загрузить выгрузку» или перетащите файл в окно`);
  // 25-го — решить бюджет рекламы на следующий месяц (по цели и отдаче прошлых кампаний, budgetPlan)
  const b25 = monthKey(t) + '-25';
  if (b25 >= from && b25 <= to && b25 >= t) {
    const b = budgetPlan({ ...adCtx(d, c.settings, t), settings: c.settings });
    const sub = b.status === 'ok' ? `≈ ${rub(b.budget, 0)}${b.booked ? ' к уже заведённой' : ''} — принесёт ≈ ${rub(b.extraIncome, 0)} сверх обычного`
      : b.status === 'planned' ? (b.short ? `мой бюджет ${rub(b.planned, 0)} — для цели не хватает ≈ ${rub(b.short, 0)}` : `моего бюджета ${rub(b.planned, 0)} хватает для цели`)
      : b.status === 'booked' ? 'уже заведённой рекламы хватает до цели' : b.status === 'unprofitable' ? 'реклама пока не окупалась — сначала сменить подход'
      : b.status === 'enough' ? 'цель достижима и без рекламы' : '';
    if (sub) add(b25, `Решить бюджет рекламы на ${fmtMonth(b.month)}`, sub + ' · Доходы → Финансы → Цели');
  }
  // события дней из «Доходов» (что вносила там сама, без выкладки глав из Мастерской)
  for (const day of d.days || []) {
    if (day.date < from || day.date > to) continue;
    for (const e of day.events || []) {
      if (e.src && String(e.src).startsWith('w:')) continue;
      const ty = EVENT_TYPES[e.type] || EVENT_TYPES.note;
      add(day.date, `${ty.label}${e.text ? ': ' + e.text : ''}`, e.type === 'outage' ? 'событие в статистике' : e.bookId ? (d.books || []).find((b) => b.id === e.bookId)?.title || '' : '', 'event');
    }
  }
  return out;
}

// Маркетинг: за 2 недели до старта выкладки и за неделю до рекламы — чего не хватает из материалов (на сегодня)
export function marketingNeeds(c) {
  const t = c.today, out = [], soon = (d, n) => d && d >= t && d <= addDays(t, n);
  const left = (d) => { const n = Math.round((new Date(d + 'T00:00:00Z') - new Date(t + 'T00:00:00Z')) / 86400000); return n === 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${n} дн.`; };
  for (const b of c.wbooks) {
    if (b.status === 'done') continue;
    const m = mkSummary(c, b);
    if (soon(b.publishStart, 14)) {
      const miss = [!m.annotation ? 'аннотация' : '', m.texts < m.textsAll ? 'тексты для постов' : '', !m.banners ? 'баннеры' : ''].filter(Boolean);
      if (miss.length) out.push({ date: t, title: `Маркетинг к старту «${b.title}» (${left(b.publishStart)})`, sub: `не хватает: ${miss.join(', ')}`, to: '/mk/' + b.id });
    }
    const incomeId = c.incomeIdOf(b);
    for (const k of c.data.campaigns || []) {
      if (k.oneOff || !incomeId || k.bookId !== incomeId || !soon(k.start, 7)) continue;
      const miss = [!m.creatives ? 'креативы' : '', !m.ads ? 'тексты объявлений' : ''].filter(Boolean);
      if (miss.length) out.push({ date: t, title: `Таргет «${k.name}» стартует ${left(k.start)}`, sub: `для таргетолога нет: ${miss.join(', ')}`, to: '/mk/' + b.id });
    }
  }
  return out;
}

// компактная строка для «Дальше»: только суть, книга — если книг в работе несколько
const strip = (h) => String(h).replace(/<[^>]+>/g, '');
function shortItem(c, x, multi) {
  const book = multi && x.sub ? ` <span class="muted">· ${x.sub.split(' · ')[0]}</span>` : '';
  const t = x.kind === 'pub' ? `Выложить ${x.ch ? `«${esc(x.ch)}»` : 'главу'}` : x.kind === 'wait' ? x.title.replace(' — выйдет сама', '') : x.title;
  const attrs = x.kind === 'pub' ? `data-act="day.pick" data-v="${x.date}"` : x.href ? '' : x.to ? `data-act="go" data-to="${x.to}"` : `data-act="${x.act}" data-id="${x.id}"`;
  return `<a class="aitem tap" href="${x.href || '#'}" ${attrs}><i class="k-${x.kind}"></i>${t}${book}</a>`;
}
// история прошедшего дня: сделанное — галочкой серым, несделанное — «→ перенесено на 30.10»
const doneCache = {};
async function loadDone(a, day) {
  if (doneCache[day]) return;
  doneCache[day] = { loading: true, items: [] };
  try { const { fetchDone } = await import('../todoist.js'); doneCache[day] = { items: await fetchDone(a.ctx().settings.todoistToken, day) }; }
  catch (e) { console.error(e); doneCache[day] = { items: [], err: e.message }; }
  if (a.ui.route === '/plan') a.rerender();
}
function histHtml(x) {
  return x.kind === 'done'
    ? `<div class="pitem pi-hist"><span class="ph-mark">${icx('check')}</span><span class="pi-body"><span class="pi-t">${esc(x.t)}</span></span></div>`
    : `<div class="pitem pi-hist moved"><span class="ph-mark">→</span><span class="pi-body"><span class="pi-t">${esc(x.t)}</span><span class="pi-s">перенесено на ${x.to.slice(8, 10)}.${x.to.slice(5, 7)}</span></span></div>`;
}
function itemHtml(c, x) {
  const body = `<span class="dot k-${x.kind}"></span><span class="pi-body"><span class="pi-t">${x.title}</span>${x.sub ? `<span class="pi-s">${x.sub}</span>` : ''}</span>`;
  if (x.kind === 'pub') {
    const today = x.date <= c.today;
    return `<div class="pitem">${body}<span class="pi-btns">${today ? `<button class="primary" data-act="pub.mark" data-id="${x.book}" data-ch="${esc(x.ch || '')}" data-pf="${esc(x.pf)}" data-mode="done">Выложила</button>` : ''}<button data-act="pub.mark" data-id="${x.book}" data-ch="${esc(x.ch || '')}" data-pf="${esc(x.pf)}" data-mode="plan" data-date="${x.date}" title="Поставить на таймер" aria-label="Поставить на таймер">${icx('timer')}</button></span></div>`;
  }
  if (x.kind === 'blog') return `<div class="pitem"><a href="#" class="pi-open tap" data-act="go" data-to="${esc(x.to)}">${body}</a><span class="pi-btns"><button class="primary" data-act="blog.published" data-id="${esc(x.id)}" title="Отметить после фактической публикации">Выложено</button></span></div>`;
  if (x.kind === 'td') return `<div class="pitem" data-drag="td" data-id="${x.tdId}"><a href="#" class="pi-open tap" data-act="td.open" data-id="${x.tdId}">${body}</a><span class="pi-btns"><button class="td-ok" data-act="td.close" data-id="${x.tdId}" title="Сделано — закроется и в Todoist" aria-label="Сделано">${icx('check')}</button></span></div>`;
  if (x.linkId && x.todoK) return `<div class="pitem"><a href="#" class="pi-open tap" data-act="go" data-to="/link/${esc(x.linkId)}">${body}</a><span class="pi-btns"><button class="td-ok" data-act="link.todoDone" data-id="${esc(x.linkId)}" data-k="${esc(x.todoK)}" title="Готово — отметится и в Todoist" aria-label="Готово">${icx('check')}</button></span></div>`;

  if (x.doneKey) return `<div class="pitem"><a href="${x.href || '#'}" class="pi-open tap"${x.to ? ` data-act="go" data-to="${x.to}"` : ''}>${body}</a><span class="pi-btns"><button class="td-ok" data-act="pl.done" data-k="${esc(x.doneKey)}" title="Сделано" aria-label="Сделано">${icx('check')}</button></span></div>`;
  // дела, которые ставит само приложение, — тоже с галочкой «Сделано» (12.11.2026, её просьба): отмеченное прячется
  const ok = `<span class="pi-btns"><button class="td-ok" data-act="pl.done" data-k="${esc(pkey(x))}" title="Сделано" aria-label="Сделано">${icx('check')}</button></span>`;
  if (x.href) return `<div class="pitem"><a class="pi-open tap" href="${x.href}">${body}</a>${ok}</div>`;
  if (x.to) return `<div class="pitem"><a class="pi-open tap" href="#" data-act="go" data-to="${x.to}">${body}</a>${ok}</div>`;
  return `<a class="pitem tap" href="#" data-act="${x.act}" data-id="${x.id}"${x.kind === 'queue' ? ` data-drag="queue"` : ''}>${body}</a>`;
}
// «×2 — перенесено» у дня цели, куда перенесли норму
const multNote = (g, day) => { const m = goalMult(g, day); return m > 1 ? ` · <b>×${m}</b> — перенесено` : ''; };

// цели на сегодня — строки как в Планере
// цели на будущий день: что по плану (без отметок — отметить можно только сегодня)
function goalRowsFuture(c, day) {
  return activeGoals(c).map((g) => { const b = g.bookId ? c.wbooksById[g.bookId] : null; return { g, s: goalStatus(g, b, day), s0: goalStatus(g, b, c.today) }; })
    .filter((x) => x.s.active && x.s.todayDay)
    .map(({ g, s0 }) => { const n = Math.max(1, Math.ceil((s0.needPerDay || Number(g.perDay) || 1) * Math.max(1, goalMult(g, day)))); const sub = g.type === 'custom' ? 'день цели' : g.type === 'finish' || g.type === 'daily' ? `по плану — отметить ${n === 1 ? 'главу' : n + ' ' + (n < 5 ? 'главы' : 'глав')}` : 'по плану'; return `<div class="pitem" data-drag="goal" data-id="${g.id}"><span class="dot k-goal"></span><a href="#" class="pi-body tap" data-act="goal.edit" data-id="${g.id}" style="color:inherit;text-decoration:none"><span class="pi-t">${esc(goalTitle(c, g))}</span><span class="pi-s">${sub}${multNote(g, day)}</span></a></div>`; }).join('');
}
function goalRowsHtml(c) {
  const t = c.today;
  return activeGoals(c).map((g) => ({ g, s: goalStatus(g, g.bookId ? c.wbooksById[g.bookId] : null, t) })).filter((x) => x.s.active && x.s.todayDay)
    .map(({ g, s }) => `<div class="pitem${s.doneToday ? ' done-today' : ''}" data-drag="goal" data-id="${g.id}">${s.doneToday ? `<span class="pi-ok">${icx('check')}</span>` : '<span class="dot k-goal"></span>'}<a href="#" class="pi-body tap" data-act="goal.edit" data-id="${g.id}" style="color:inherit;text-decoration:none"><span class="pi-t">${esc(goalTitle(c, g))}</span><span class="pi-s">${goalToday(c, g, s)}${multNote(g, t)}</span></a>${g.type === 'custom' ? `<span class="pi-btns"><button class="${s.doneToday ? 'link' : 'primary'}" data-act="goal.check" data-id="${g.id}">${s.doneToday ? 'отменить' : 'Сделала'}</button></span>` : ''}</div>`).join('');
}
// Колонка «Сегодня» на широком экране: что требует внимания сегодня + ближайшая неделя
export function sideToday(c) {
  const t = c.today, items = planItems(c, t, addDays(t, 7)), by = {};
  for (const x of items) (by[x.date] ||= []).push(x);
  const today = (by[t] || []), goals = goalRowsHtml(c);
  const next = Object.keys(by).filter((k) => k > t).sort();
  const multi = c.wbooks.filter((b) => (b.status || 'progress') === 'progress').length > 1;
  return `<div class="side-h"><div class="side-k">Сегодня</div><div class="side-date">${dayName(t, t).replace('Сегодня · ', '')}</div></div>
    <div class="side-stats"><div><span>Написано</span><b>+${alNum(c.writtenToday)} а.л.</b></div><div><span>За 7 дней</span><b>${alNum(c.writtenWeek)} а.л.</b></div></div>
    <div class="side-card">${today.length || goals ? `<div class="plist">${goals}${today.map((x) => itemHtml(c, x)).join('')}</div>` : '<p class="small muted" style="margin:0">На сегодня всё сделано ✓</p>'}</div>
    ${next.length ? `<div class="side-k" style="margin-top:20px">Неделя</div><div class="agenda side-agenda">${next.map((k) => `<div class="arow"><span class="ad">${DOW[dowI(k)]} ${Number(k.slice(8, 10))}</span><span class="ai">${by[k].map((x) => shortItem(c, x, multi)).join('')}</span></div>`).join('')}</div>` : ''}
    <button class="link side-more" data-act="go" data-to="/plan">Открыть Планер →</button>`;
}

// Компактный блок дел на сегодня — в левом меню на компьютере: только то, что требует действия
export function navToday(c) {
  const t = c.today;
  // только сегодняшнее: напоминания и важное на текущий день (будущее — в «Скоро» ниже)
  const imp = planItems(c, t, t).filter((x) => x.date === t && x.kind !== 'wait' && x.kind !== 'done');
  const goals = activeGoals(c).map((g) => ({ g, s: goalStatus(g, g.bookId ? c.wbooksById[g.bookId] : null, t) })).filter((x) => x.s.active && x.s.todayDay && !x.s.doneToday);
  const when = (d) => (d === t ? '' : d === addDays(t, 1) ? 'завтра' : 'послезавтра');
  const row = (kind, title, sub, attrs, btn = '') => `<div class="nt-item" ${attrs}><i class="k-${kind}"></i><div class="nt-body"><div class="nt-t">${title}</div>${sub ? `<div class="nt-s">${sub}</div>` : ''}${btn}</div></div>`;
  const items = [
    ...goals.map(({ g, s }) => row('goal', esc(goalTitle(c, g)), goalToday(c, g, s), `data-act="goal.edit" data-id="${g.id}" role="button" tabindex="0"`, g.type === 'custom' ? `<button class="nt-btn" data-act="goal.check" data-id="${g.id}">Сделала</button>` : '')),
    ...imp.map((x) => x.kind === 'pub'
      ? row('pub', `Выложить ${x.ch ? `«${esc(x.ch)}»` : 'главу'}`, '', '', `<span class="nt-btns"><button class="nt-btn" data-act="pub.mark" data-id="${x.book}" data-ch="${esc(x.ch || '')}" data-pf="${esc(x.pf)}" data-mode="done">Выложила</button><button class="nt-btn" data-act="pub.mark" data-id="${x.book}" data-ch="${esc(x.ch || '')}" data-pf="${esc(x.pf)}" data-mode="plan" title="На таймер" aria-label="На таймер">${icx('timer')}</button></span>`)
      : row(x.kind, x.title, when(x.date), x.href ? `onclick="location.href='${x.href}'" role="link" tabindex="0"` : x.to ? `data-act="go" data-to="${x.to}" role="button" tabindex="0"` : `data-act="${x.act}" data-id="${x.id}" role="button" tabindex="0"`)),
  ];
  const shown = items.slice(0, 5), more = items.length - shown.length;
  // скоро: ближайшие 7 дней — выкладка, сроки, напоминания (без того, что уже выше)
  const soon = planItems(c, addDays(t, 1), addDays(t, 7)).filter((x) => x.kind !== 'done' && x.date > t)
    .sort((x, y) => x.date.localeCompare(y.date)).slice(0, 4);
  const soonHtml = soon.length ? `<div class="nav-soon"><div class="nt-k">Скоро</div>${soon.map((x) => `<div class="nt-soon"><span class="nt-d">${DOW[dowI(x.date)]} ${Number(x.date.slice(8, 10))}</span><span>${x.kind === 'pub' ? `Выложить ${x.ch ? `«${esc(x.ch)}»` : 'главу'}` : x.kind === 'wait' ? x.title.replace(' — выйдет сама', '') : x.title}</span></div>`).join('')}</div>` : '';
  // два блока: «сегодня» и отдельно, светлее, — «Скоро»
  return `<div class="nav-day"><div class="nav-today"><div class="nt-date">${dayName(t, t).replace('Сегодня · ', '')}</div>
    ${items.length ? shown.join('') + (more ? `<button class="link nt-more" data-act="go" data-to="/plan">ещё ${more} →</button>` : '') : '<div class="nt-empty">Срочных дел нет ✓</div>'}
    <div class="nt-stat">написано сегодня <b>+${alNum(c.writtenToday)} а.л.</b></div></div>
    ${soonHtml}</div>`;
}

export function planView(a) {
  const c = a.ctx(), t = c.today, d = c.data, ui = a.ui;
  const sel = ui.planDay && ui.planDay >= addDays(t, -60) ? ui.planDay : t;
  // полоска из 7 дней: сегодня — посередине (три дня до и три после); стрелки листают на неделю
  const wk = addDays(t, 7 * (ui.planWeek || 0) - 3);
  const items = planItems(c, wk < t ? wk : t, addDays(sel > t ? sel : t, 35));
  const by = {};
  for (const x of items) (by[x.date] ||= []).push(x);
  // неделя
  const strip = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(wk, i), list = by[day] || [];
    const kinds = [...new Set(list.map((x) => x.kind))].slice(0, 3);
    return `<button class="wday${day === t ? ' today' : ''}${day === sel ? ' on' : ''}" data-act="plan.day" data-v="${day}"><span class="wk-d">${DOW[dowI(day)]}</span><span class="wk-n">${Number(day.slice(8, 10))}</span><span class="wk-dots">${kinds.map((k) => `<i class="k-${k}"></i>`).join('')}</span></button>`;
  }).join('');
  const dayList = by[sel] || [];
  // прошедший день: что сделано (из Todoist и по связям) и что перенесено дальше
  const past = sel < t, dc = past ? doneCache[sel] : null, tdOn = !!c.settings.todoistToken && !c.settings.todoistOff;
  const linksDone = past ? (d.w_links || []).flatMap((l) => (l.todos || []).filter((x) => x.done && x.doneAt === sel).map((x) => ({ t: x.text }))) : [];
  const hist = past ? dayHistory({ done: (dc?.items || []).map((x) => ({ t: tdText(x.t) })), moved: (c.settings.todoist?.moved || []).map((m) => ({ ...m, t: tdText(m.t) })), linksDone }, sel) : [];
  const histWait = past && tdOn && !dc;
  if (histWait) loadDone(a, sel);
  // цели — только на сегодня: что осталось по норме, своя цель — с кнопкой «Сделала»
  const goalHtml = sel === t ? goalRowsHtml(c) : sel > t ? goalRowsFuture(c, sel) : '';
  // дальше: следующие 14 дней после выбранного
  // «Дальше»: всё на 10 дней, а важное из «Доходов» (налог, Rocket, реклама) — на месяц вперёд
  const far = addDays(sel, 10);
  for (const k of Object.keys(by)) if (k > far) { by[k] = by[k].filter((x) => ['money', 'utm', 'utm-expiry', 'event'].includes(x.kind)); if (!by[k].length) delete by[k]; }
  const nextDays = Object.keys(by).filter((k) => k > sel && k <= addDays(sel, 35)).sort();
  const multi = c.wbooks.filter((b) => (b.status || 'progress') === 'progress').length > 1;
  const inWork = c.wbooks.filter((b) => (b.status || 'progress') === 'progress');
  const live = d.w_contests.filter((x) => !(x.end && x.end < t) && x.status !== 'done');
  const qTodo = d.w_queue.filter((x) => !x.done);
  const html = `
  <div class="card week">
    <div class="row between wk-head"><button class="nav-arr" data-act="plan.week" data-v="-1" aria-label="Прошлая неделя">${ic('chevron')}</button>
      <span class="small muted">${Number(wk.slice(8, 10))} ${MONG[Number(wk.slice(5, 7)) - 1]} – ${Number(addDays(wk, 6).slice(8, 10))} ${MONG[Number(addDays(wk, 6).slice(5, 7)) - 1]}${ui.planWeek ? ' · <button class="link" data-act="plan.week" data-v="0">к сегодня</button>' : ''}</span>
      <button class="nav-arr next" data-act="plan.week" data-v="1" aria-label="Следующая неделя">${ic('chevron')}</button></div>
    <div class="wstrip">${strip}</div>
  </div>
  <div class="card" data-day="${sel}"><div class="row between plan-dayh"><h2 style="margin:0">${((x) => { const i = x.indexOf(' · '); return i > 0 ? `${x.slice(0, i)}<span class="dn-d"><span class="dn-dot"> · </span>${x.slice(i + 3)}</span>` : x; })(dayName(sel, t))}</h2><button class="plus-btn" data-act="td.addPlan" data-d="${sel}" title="Добавить дело" aria-label="Добавить дело">${ic('plus')}</button></div>
    ${c.settings.todoistToken && !c.settings.todoistOff && c.settings.todoist?.err ? `<p class="td-warn">Todoist не обновился: ${esc(String(c.settings.todoist.err).slice(0, 120))} · <button class="link" data-act="td.syncNow">Обновить</button></p>` : ''}
    ${dayList.length || goalHtml || hist.length ? `<div class="plist">${goalHtml}${dayList.map((x) => itemHtml(c, x)).join('')}${hist.map(histHtml).join('')}</div>` : `<p class="small muted" style="margin:0">${histWait ? 'Смотрю, что было сделано…' : 'Дел на этот день нет.'}</p>`}
    ${sel >= t ? `<form class="pq-add" data-form="plan.quick" data-d="${sel}"><span class="pq-plus" aria-hidden="true">${ic('plus')}</span><input name="t" autocomplete="off" enterkeyhint="done" placeholder="Новое дело" aria-label="Новое дело"><span class="pq-hint">Enter — добавить. Дату можно словами: «завтра», «в пятницу», «20.11»</span></form>` : ''}</div>
  ${nextDays.length ? `<div class="card"><h2 style="margin:0 0 4px">Дальше</h2><div class="agenda">${nextDays.map((k) => `<div class="arow"><span class="ad">${DOW[dowI(k)]} ${Number(k.slice(8, 10))}${k.slice(5, 7) !== sel.slice(5, 7) ? `.${k.slice(5, 7)}` : ''}</span><span class="ai">${by[k].map((x) => shortItem(c, x, multi)).join('')}</span></div>`).join('')}</div></div>` : ''}
  <div class="psec-h"><h2>Цели <span class="muted">${activeGoals(c).length || ''}</span></h2><button class="small-btn" data-act="goal.new">+ Цель</button></div>
  ${goalsSection(c)}
  <div class="psec-h"><h2>Что пишу дальше <span class="muted">${qTodo.length || ''}</span></h2><button class="small-btn" data-act="queue.new">+ В очередь</button></div>
  ${queue(c)}
  ${inWork.length ? `<div class="psec-h"><h2>Книги в работе <span class="muted">${inWork.length}</span></h2></div>${booksPlan(c, inWork)}` : ''}
  ${live.length ? `<div class="psec-h"><h2>Конкурсы <span class="muted">${live.length}</span></h2><button class="link small" data-act="go" data-to="/marketing/contests">Все конкурсы →</button></div>${live.map((x) => contestCard(c, x)).join('')}` : ''}`;
  return { html };
}
acts['plan.day'] = (d) => { app().ui.planDay = d.v; };

// ---------- перетащить дело или цель на другой день недели ----------
const DOWS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dayTxt = (d) => `${DOWS[new Date(d + 'T00:00:00Z').getUTCDay()]} ${Number(d.slice(8, 10))}`;
async function moveItem(kind, id, from, to) {
  const c = app().ctx(), st = app().store;
  if (kind === 'goal') {
    const g = c.data.w_goals.find((x) => x.id === id);
    if (!g) return;
    if (to < c.today) { toast('Цель можно перенести только на сегодня или вперёд'); return; }
    const prev = g.moved || {};
    await st.put('w_goals', { ...g, moved: moveGoalDay(g, from, to) });
    toast(`Цель на ${dayTxt(from)} перенесена на ${dayTxt(to)}`, { undo: () => st.put('w_goals', { ...g, moved: prev }) });
  } else if (kind === 'queue') {
    const x = c.data.w_queue.find((q) => q.id === id);
    if (!x) return;
    await st.put('w_queue', { ...x, due: to });
    toast(`Перенесено на ${dayTxt(to)}`, { undo: () => st.put('w_queue', x) });
  } else if (kind === 'td') {
    const x = ownTasks(c.settings).find((y) => y.id === id), was = x?.d || '';
    try { await moveOwnTask(id, to); } catch (e) { toast('Не получилось перенести в Todoist: ' + (e.message || e)); return; }
    toast(`Перенесено на ${dayTxt(to)} — и в Todoist`, { undo: () => moveOwnTask(id, was) });
  }
}
let drag = null;
const DRAG_MS = 380; // на телефоне — подержать палец
function dragStart(e) {
  const el = e.target.closest('[data-drag]');
  if (!el || e.button > 0 || !document.querySelector('.wstrip') || e.target.closest('button:not(.pi-body), select, input, textarea')) return;
  const from = el.closest('[data-day]')?.dataset.day || app().ctx().today;
  drag = { el, kind: el.dataset.drag, id: el.dataset.id, from, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType !== 'mouse', pid: e.pointerId };
  if (drag.touch) drag.timer = setTimeout(() => drag && begin(e.clientX, e.clientY), DRAG_MS);
}
function begin(x, y) {
  drag.on = true;
  const r = drag.el.getBoundingClientRect(), gh = document.createElement('div');
  gh.className = 'drag-ghost'; gh.textContent = drag.el.querySelector('.pi-t')?.textContent || '';
  gh.style.width = Math.min(r.width, 340) + 'px';
  document.body.append(gh); drag.ghost = gh; drag.el.classList.add('dragging'); document.documentElement.classList.add('is-dragging');
  navigator.vibrate?.(15);
  moveGhost(x, y);
}
function moveGhost(x, y) {
  drag.ghost.style.transform = `translate(${x + 12}px, ${y - 18}px)`;
  const w = document.elementFromPoint(x, y)?.closest('.wday');
  document.querySelectorAll('.wday.drop').forEach((b) => b !== w && b.classList.remove('drop'));
  if (w && w.dataset.v !== drag.from) w.classList.add('drop');
  drag.target = w && w.dataset.v !== drag.from ? w.dataset.v : null;
}
function dragMove(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
  if (!drag.on) {
    if (drag.touch) { if (dist > 8) { clearTimeout(drag.timer); drag = null; } return; } // палец поехал — это прокрутка
    if (dist < 6) return;
    begin(e.clientX, e.clientY);
  }
  moveGhost(e.clientX, e.clientY);
}
async function dragEnd(e) {
  if (!drag || (e && e.pointerId !== drag.pid)) return;
  const d = drag; drag = null; clearTimeout(d.timer);
  if (!d.on) return;
  d.ghost.remove(); d.el.classList.remove('dragging'); document.documentElement.classList.remove('is-dragging');
  document.querySelectorAll('.wday.drop').forEach((b) => b.classList.remove('drop'));
  // клик после перетаскивания не должен открывать задачу
  const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, true), 400);
  if (d.target && e?.type === 'pointerup') await moveItem(d.kind, d.id, d.from, d.target);
}
if (!window.__planDrag) {
  window.__planDrag = true;
  document.addEventListener('pointerdown', dragStart);
  document.addEventListener('pointermove', dragMove);
  document.addEventListener('pointerup', dragEnd);
  document.addEventListener('pointercancel', dragEnd);
  document.addEventListener('touchmove', (e) => { if (drag?.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (e.target.closest?.('[data-drag]')) e.preventDefault(); }); // ссылки внутри строки не тащим «по-браузерному»
}
acts['day.pick'] = (d) => { app().ui.planDay = d.v; window.scrollTo(0, 0); };
// «+ Дело» в Планере: задача сразу в Todoist — к книге (проект «Книги», раздел книги) или в «Мастерскую»
// («Деньги и реклама», если по тексту про деньги/рекламу, иначе «Дела»); книга подставляется сама, пока пишешь
// раздел «Мастерской» по смыслу: деньги/реклама/таргетолог → «Деньги и реклама», переписка → «Связи», остальное → «Дела»
const autoSecOf = (text, ct) => (ct?.kind === 'target' || MONEY_RE.test(text) ? 'Деньги и реклама'
  : ct || /написать|ответить|сообщени|позвонить|связаться|письмо/i.test(text) ? 'Связи' : 'Дела');
const shortT = (t) => String(t).split(/[.!?:]/)[0].trim();
async function addPlanTask({ content, date, b, section, contact, quiet = false }) {
  const c = app().ctx(), dd = `${date.slice(8, 10)}.${date.slice(5, 7)}`;
  try {
    if (contact) {
      await addLinkedTask(contact.id, { text: content, date, section: b ? 'book:' + b.id : section });
      toast(`Добавлено на ${dd} и к контакту` + (c.settings.todoistToken ? ' · Todoist синхронизируется' : ''));
      return true;
    }
    const project = b ? 'Книги' : 'Мастерская';
    const task = await addOwnTask(app().ctx().settings, { project, section, content, date });
    const td = app().ctx().settings.todoist || {};
    await app().store.saveSettings({ todoist: { ...td, own: [...(td.own || []), task] } });
    toast(`${quiet ? `На ${dd}` : 'Добавлено в Todoist'} · ${project} → ${section}`);
    return true;
  } catch (e) { toast(`Не получилось добавить «${content}»: ${e.message}`); return false; }
}
// строка «Новое дело» в дне: Enter — и дело в Планере; дата из слов («завтра», «в пятницу», «20.11»), книга, контакт и раздел — сами
forms['plan.quick'] = async (fd, f) => {
  const c = app().ctx(), raw = String(fd.get('t') || '').trim(); if (!raw) return false;
  const q = parseQuick(raw, c.today), content = q.text || raw, date = q.date || f.dataset.d || c.today;
  const b = bookGuess(content, c.wbooks) || null, low = content.toLocaleLowerCase('ru');
  const contacts = (c.data.w_links || []).filter((x) => x.kind === 'target' || x.kind === 'people');
  const contact = contacts.find((x) => x.name && low.includes(String(x.name).toLocaleLowerCase('ru'))) || null;
  const section = b ? shortT(b.title) : autoSecOf(content, contact);
  const inp = f.querySelector('input'); if (inp) { inp.value = ''; inp.focus(); }
  await addPlanTask({ content, date, b, section, contact, quiet: true });
  return false;
};
acts['td.addPlan'] = (d) => {
  const c = app().ctx(), short = t => String(t).split(/[.!?:]/)[0].trim();
  const order = { progress: 0, idea: 1, done: 2 };
  const books = [...c.wbooks].sort((x, y) => (order[x.status || 'progress'] ?? 1) - (order[y.status || 'progress'] ?? 1));
  const contacts = (c.data.w_links || []).filter(x => x.kind === 'target' || x.kind === 'people');
  const selected = String(d.contact || '');
  const SECS = ['Дела', 'Связи', 'Деньги и реклама'];
  // раздел «Мастерской» по смыслу: деньги/реклама/таргетолог → «Деньги и реклама», переписка → «Связи», остальное → «Дела»
  const autoSec = (text, ct) => (ct?.kind === 'target' || MONEY_RE.test(text) ? 'Деньги и реклама'
    : ct || /написать|ответить|сообщени|позвонить|связаться|письмо/i.test(text) ? 'Связи' : 'Дела');
  const sel0 = contacts.find(x => x.id === selected);
  openSheet('Новое дело', `<label for="pdc" style="margin-top:0">Что сделать</label>
    <input id="pdc" name="t" required autocomplete="off" placeholder="Например: написать таргетологу">
    <div class="f2"><div><label for="pdd">Когда</label><input id="pdd" type="date" name="d" value="${d.d || c.today}" required></div>
    <div><label for="pdbook">Книга</label><select id="pdbook" name="book"><option value="">Без книги</option>${books.map(b => opt(b.id, short(b.title), '')).join('')}</select></div></div>
    ${contacts.length ? `<div id="pdcwrap"><label for="pcontact">С кем связано <span class="small muted">необязательно</span></label><select id="pcontact" name="contact"><option value="">Ни с кем</option>${contacts.map(x => opt(x.id, x.name, selected)).join('')}</select></div>` : ''}
    <p class="pd-where">В Todoist: <span id="pdproj">Мастерская</span> → <select id="pdsec" name="sec" aria-label="Раздел в Todoist">${SECS.map(x => opt(x, x, autoSec('', sel0))).join('')}</select><span id="pdbsec" hidden></span></p>`, async (fd) => {
    const content = String(fd.get('t') || '').trim(), date = String(fd.get('d') || '');
    if (!content || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {toast('Укажите дело и дату');return false;}
    const bid = String(fd.get('book') || '');
    const b = bid ? app().ctx().wbooksById[bid] : null;
    if (bid && !b) {toast('Книга больше не найдена');return false;}
    const section = b ? short(b.title) : SECS.includes(fd.get('sec')) ? String(fd.get('sec')) : 'Дела';
    const contact = contacts.find(x=>x.id===fd.get('contact'));
    // окно закрывается сразу, задача уходит в Todoist в фоне — без ожидания и без повторного нажатия
    closeSheet();
    await addPlanTask({ content, date, b, section, contact });
  }, { submitText: 'Добавить' });
  const inp = document.getElementById('pdc'), book = document.getElementById('pdbook'), contact = document.getElementById('pcontact');
  const sec = document.getElementById('pdsec'), proj = document.getElementById('pdproj'), bsec = document.getElementById('pdbsec');
  const touched = {};
  for (const [el, k] of [[book, 'book'], [contact, 'contact'], [sec, 'sec']]) el?.addEventListener('change', e => { if (e.isTrusted) touched[k] = true; sync(); });
  // строка «В Todoist: …» — с книгой: «Книги → книга»; без книги: «Мастерская → раздел» (раздел можно поменять)
  function sync() {
    const b = c.wbooksById[book.value], ct = contacts.find(x => x.id === contact?.value), text = inp.value.trim();
    if (!touched.sec) sec.value = autoSec(text, ct);
    proj.textContent = b ? 'Книги' : 'Мастерская';
    sec.hidden = !!b; bsec.hidden = !b; bsec.textContent = b ? short(b.title) : '';
    // «С кем связано» — только для дел в «Связи» или когда в тексте назван контакт (тогда он уже выбран)
    const cw = document.getElementById('pdcwrap');
    if (cw) cw.hidden = !(contact.value || (!b && sec.value === 'Связи'));
  }
  inp?.addEventListener('input', () => {
    const text = inp.value.trim(), low = text.toLocaleLowerCase('ru');
    if (!touched.book) book.value = bookGuess(text, c.wbooks)?.id || '';
    // контакт — если его имя есть в тексте (или «таргетолог», когда таргетолог один)
    if (contact && !touched.contact) {
      const byName = contacts.find(x => x.name && low.includes(String(x.name).toLocaleLowerCase('ru')));
      const targets = contacts.filter(x => x.kind === 'target');
      contact.value = byName?.id || (targets.length === 1 && /таргетолог/i.test(text) ? targets[0].id : '') || (text ? '' : selected);
    }
    sync();
  });
  sync();
  inp?.focus();
  return false;
};
// «Обновить» в Планере: сначала свои дела, потом вся синхронизация (итог — уведомлением)
acts['td.syncNow'] = async () => {
  const { refreshOwn, runTodoist } = await import('../tdsync.js');
  toast('Обновляю из Todoist…');
  await refreshOwn(app(), { force: true });
  await runTodoist(app(), { force: true });
  return false;
};
acts['plan.week'] = (d) => { const u = app().ui; u.planWeek = d.v === '0' ? 0 : (u.planWeek || 0) + Number(d.v); u.planDay = d.v === '0' ? null : addDays(app().ctx().today, 7 * u.planWeek); if (u.planWeek === 0) u.planDay = null; };

// ---------- книги в работе: коротко — что дальше, сколько выложено, кнопки ----------
const dleft = (date, today) => Math.round((new Date(date + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000);
const leftTxt = (n) => (n < 0 ? `просрочено на ${-n} дн.` : n === 0 ? 'сегодня' : `осталось ${n} дн.`);
function booksPlan(c, list) {
  if (!list.length) return '<div class="card"><p class="muted small" style="margin:0">Книг в работе нет. Поставьте книге статус «В процессе» — она появится здесь.</p></div>';
  return `<div class="card plist-card">${list.map((b) => `<div class="pbook">
      <a href="#" class="pbook-t" data-act="go" data-to="/book/${b.id}"><span class="mk-cover">${b.cover ? `<img src="${b.cover}" alt="">` : `<span>${esc(b.title.slice(0, 1))}</span>`}</span><b>${esc(b.title)}</b></a>
      ${progressBlock(c, b)}
      <div class="row pbook-actions"><button class="primary" data-act="ch.publish" data-id="${b.id}">Выложила главу</button><button data-act="wb.dates" data-id="${b.id}">Сроки</button><button data-act="wb.finish" data-id="${b.id}">Книга завершена</button></div>
    </div>`).join('')}</div>`;
}
// Сроки: график выкладки (начало + дни недели) и примерное число глав — даты «выкладка до» и «допишу к» считаются сами;
// поставить свою дату можно, но не обязательно
acts['wb.dates'] = (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id];
  const s = bookSchedule({ ...b, publishUntil: '', finishBy: '' }, c.today), days = new Set((b.pubDays || []).map(Number));
  openSheet(`Сроки — ${b.title}`, `
    <div class="f2"><div><label for="ps" style="margin-top:0">Начало выкладки</label><input id="ps" type="date" name="publishStart" value="${b.publishStart || ''}"></div>
    <div><label for="pc" style="margin-top:0">Глав в книге, примерно</label><input id="pc" name="planChapters" inputmode="numeric" value="${b.planChapters || ''}"></div></div>
    <label>Дни выкладки</label><div class="checks dow">${DOW.map((x, i) => `<label class="check"><input type="checkbox" name="dow" value="${i + 1}"${days.has(i + 1) ? ' checked' : ''}>${x}</label>`).join('')}</div>
    <div class="f2"><div><label for="pu">Выкладка до</label><input id="pu" type="date" name="publishUntil" value="${b.publishUntil || ''}"><div class="small muted">${s.untilAuto ? `сама считаю: ${fmtDate(s.untilAuto)}` : 'посчитаю сама по графику'}</div></div>
    <div><label for="fb">Допишу к</label><input id="fb" type="date" name="finishBy" value="${b.finishBy || ''}"><div class="small muted">${s.finishAuto ? `по темпу: ${fmtDate(s.finishAuto)}` : 'посчитаю по темпу письма'}</div></div></div>
    <div class="hint">Даты можно не заполнять — они считаются сами по графику, числу глав и темпу письма. Своя дата заменит расчёт. В дни выкладки на Главной появится напоминание выложить главу, если она ещё не отмечена и не стоит на таймере. Начало выкладки отметится событием «Старт книги» в «Доходах» (если выкладка началась больше недели назад — событие не ставлю).</div>`, async (fd) => {
    const patch = { publishStart: fd.get('publishStart') || '', pubDays: fd.getAll('dow').map(Number), planChapters: N(fd.get('planChapters')) || null, publishUntil: fd.get('publishUntil') || '', finishBy: fd.get('finishBy') || '' };
    await app().store.patch('w_books', b.id, patch);
    // старт давно прошедшей выкладки событием не ставим — оно уже неактуально (если не стояло раньше)
    const had = (app().store.data.days || []).some((x) => (x.events || []).some((e) => e.src === `w:${b.id}:start`));
    if (patch.publishStart && (had || patch.publishStart >= addDays(c.today, -7))) await startEvent(c, { ...b, ...patch }, patch.publishStart);
    else if (!patch.publishStart) await removeEvent(`w:${b.id}:start`);
    toast('Сроки сохранены');
  });
};
acts['wb.finish'] = (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id];
  openSheet(`Книга завершена — ${b.title}`, `<label for="fd">Дата завершения</label><input id="fd" type="date" name="date" value="${c.today}" required>
    <div class="hint">Книга получит статус «Завершена» (дописана). В «Доходах» событие «Завершение книги» встанет на день выхода последней главы или «От автора», если выкладка ещё идёт.</div>`, async (fd) => {
    const date = fd.get('date') || c.today;
    await app().store.patch('w_books', b.id, { status: 'done', finishedAt: date });
    await syncFinish(c, { ...b, status: 'done', finishedAt: date }); // в «Доходах» — в день выхода последней главы
    toast('Поздравляю с завершением!');
  }, { submitText: 'Завершена' });
};
// «Выложила главу» — тот же лист, что на странице книги: главы × площадки, сразу или отложенно
acts['ch.publish'] = (d) => acts['pub.mark']({ id: d.id });

// ---------- конкурсы ----------
// конкурсы: «Идут» → «Итоги» (приём закрыт: ждём или пора отметить, чем закончилось) → «Архив»
export function contests(c) {
  const all = c.data.w_contests, ui = app().ui;
  const ph = (x) => contestPhase(x, c.today), grp = (x) => (ph(x) === 'open' ? 'open' : ph(x) === 'past' ? 'past' : 'res');
  if (!all.length) return '<div class="card"><p class="muted small" style="margin:0">Добавьте конкурс: вставьте условия со страницы — приложение само разберёт даты, объём и почту, проверит книгу и напомнит отправить.</p></div>';
  const n = { open: 0, res: 0, past: 0 }; for (const x of all) n[grp(x)]++;
  const due = all.filter((x) => ph(x) === 'results').length;
  const tab = n[ui.ctTab] ? ui.ctTab : n.open ? 'open' : n.res ? 'res' : 'past';
  const q = (ui.ctQ || '').toLowerCase();
  let list = all.filter((x) => grp(x) === tab);
  if (tab === 'past' && q) list = list.filter((x) => [x.name, x.platform, ...contestBookIds(x).map((id) => c.wbooksById[id]?.title)].join(' ').toLowerCase().includes(q));
  list.sort((x, y) => (tab === 'open' ? (x.end || '9999').localeCompare(y.end || '9999') : tab === 'res' ? (ph(y) === 'results') - (ph(x) === 'results') || (x.results || x.end || '').localeCompare(y.results || y.end || '') : (y.end || '').localeCompare(x.end || '')));
  const T = [['open', 'Идут'], ['res', 'Итоги'], ['past', 'Архив']].filter(([k]) => n[k] || k === 'open');
  const tabs = n.res || n.past ? `<div class="idea-seg ct-tabs">${T.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-act="ct.tab" data-v="${k}">${t}${n[k] ? ` <span>${n[k]}</span>` : ''}${k === 'res' && due ? '<i class="ct-dot" title="Пора отметить итоги"></i>' : ''}</button>`).join('')}</div>` : '';
  const body = tab === 'past'
    ? `${n.past > 8 ? `<input type="search" value="${esc(ui.ctQ || '')}" placeholder="Найти конкурс или книгу" data-chg="ct.q" aria-label="Найти конкурс" style="margin-bottom:8px">` : ''}
       ${list.length ? `<div class="card list ct-arch">${list.map((x) => (ui.openContest === x.id ? `<div class="ct-arch-open">${contestCard(c, x)}</div>` : archRow(c, x))).join('')}</div>` : '<div class="card"><p class="muted small" style="margin:0">Ничего не нашлось.</p></div>'}`
    : list.length ? list.map((x) => contestCard(c, x)).join('') : '<div class="card"><p class="muted small" style="margin:0">Сейчас конкурсов нет.</p></div>';
  return tabs + body;
}
// строка архива: название, когда, книги и чем закончилось; нажать — полная карточка
function archRow(c, x) {
  const sent = contestSent(x), out = x.outcome || {};
  const books = contestBookIds(x).map((id) => c.wbooksById[id] ? `${esc(c.wbooksById[id].title)} — ${id in sent ? (OUTCOMES[out[id]] || 'подала') : 'не подавала'}` : '').filter(Boolean);
  const win = Object.values(out).some((v) => v === 'win' || v === 'short');
  return `<a class="item ct-arow" href="#" data-act="ct.open" data-id="${x.id}"><span><b>${esc(x.name || 'Конкурс')}</b>${win ? ` <span class="ct-medal">${Object.values(out).includes('win') ? 'Победа' : 'Шорт-лист'}</span>` : ''}<span class="sub">${[x.platform ? esc(x.platform) : '', x.end ? `приём до ${fmtDate(x.end)}` : '', ...books].filter(Boolean).join(' · ')}</span></span>${ic('chevron')}</a>`;
}
acts['ct.goRes'] = (d) => { app().ui.ctTab = 'res'; app().go('/marketing'); setTimeout(() => document.querySelector('.ct-tabs')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80); };
acts['ct.tab'] = (d) => { app().ui.ctTab = d.v; app().ui.openContest = null; };
changes['ct.q'] = (v) => { app().ui.ctQ = v.trim(); app().rerender(); };
acts['ct.open'] = (d) => { app().ui.openContest = app().ui.openContest === d.id ? null : d.id; };
// чем закончилось для книги; когда отмечено всё поданное — конкурс уходит в архив
acts['contest.outcome'] = async (d) => {
  const x = app().ctx().data.w_contests.find((i) => i.id === d.id), out = { ...(x.outcome || {}) };
  if (out[d.b] === d.v) delete out[d.b]; else out[d.b] = d.v;
  const nx = { ...x, outcome: out };
  const toArch = contestPhase(nx, app().ctx().today) === 'past' && contestPhase(x, app().ctx().today) !== 'past';
  await app().store.put('w_contests', { ...nx, ...(toArch ? { status: 'done' } : x.status === 'done' && !Object.keys(out).length ? { status: 'sent' } : {}) });
  toast(toArch ? 'Отмечено — конкурс в «Архиве»' : 'Отмечено', { undo: async () => { await app().store.put('w_contests', x); } });
  return false;
};

const vol = (x) => { const v = contestVol(x); return x.minChars && x.maxChars ? `от ${v(x.minChars)} до ${v(x.maxChars)}` : x.minChars ? `от ${v(x.minChars)}` : x.maxChars ? `до ${v(x.maxChars)}` : ''; };
const dm = (d) => fmtDate(d).slice(0, 5);
// имя файла с кнопкой «скопировать» — если браузер сохранит файл под другим именем, его легко переименовать
const fnChip = (name, label = '') => `<span class="ct-fnc">${label ? `<i>${label}:</i> ` : ''}<code>${esc(name)}</code><button class="link" data-act="copy" data-text="${esc(name)}" title="Скопировать имя файла" aria-label="Скопировать имя файла">${ic('copy')}</button></span>`;
// карточка конкурса: главное — фактами, книги — с проверкой условий и кнопками, полный текст — свёрнут
// текст условий со страницы — аккуратно: служебные пары («Срок приема работ — 31.07…») уходят в карточку выше,
// остальное — абзацами, списки «— …» — списком, короткие строки с двоеточием — подзаголовками
const COND_KEYS = /^(правила конкурса|срок при[её]ма работ|оглашение результатов|размер книги|жанры|призовой фонд|приз[ы]?|участники|работы|описание)$/i;
// условия для показа: «сырая» страница — почищенной; первая строка-название (уже в заголовке карточки) — не повторяем
function condText(x) {
  const lines = cleanContestText(x.conditions || '').split('\n');
  if (lines[0]?.trim().toLowerCase() === String(x.name || '').trim().toLowerCase()) lines.shift();
  return lines.join('\n');
}
function conditionsHtml(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const out = [];
  let list = null;
  const flush = () => { if (list) { out.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) { const nx = lines.slice(i + 1).find(Boolean) || ''; if (!/^[—–\-•*·]\s/.test(nx)) flush(); continue; } // пустая строка между пунктами — список не рвём
    if (COND_KEYS.test(l)) { if (lines[i + 1] && !COND_KEYS.test(lines[i + 1])) i++; continue; } // даты, объём, жанры уже стоят в карточке выше
    const li = /^[—–\-•*·]\s*(.+)$/.exec(l);
    if (li) { (list ||= []).push(li[1].replace(/[;.]$/, '')); continue; }
    flush();
    if (l.length <= 60 && /:$/.test(l)) out.push(`<h4>${esc(l.replace(/:$/, ''))}</h4>`);
    else out.push(`<p>${esc(l)}</p>`);
  }
  flush();
  return `<div class="ct-cond">${out.join('')}</div>`;
}
// после приёма у книги: чем закончилось (поданной) или «не подавала»
function outcomeHtml(x, id, sent) {
  if (!sent) return '<span class="small muted">не подавала</span>';
  const cur = (x.outcome || {})[id];
  return `<span class="ct-out">${Object.entries(OUTCOMES).map(([k, t]) => `<button class="ct-oc${cur === k ? ' on ' + k : ''}" data-act="contest.outcome" data-id="${x.id}" data-b="${id}" data-v="${k}">${t}</button>`).join('')}</span>`;
}
export function contestCard(c, x, { forBook = null } = {}) {
  autoConditions(x);
  const left = x.end ? Math.round((new Date(x.end + 'T00:00:00Z') - new Date(c.today + 'T00:00:00Z')) / 864e5) : null;
  const over = (left != null && left < 0) || x.status === 'done', phase = contestPhase(x, c.today);
  const badge = phase === 'wait' ? `<span class="badge">итоги до ${dm(x.results)}</span>` : phase === 'results' ? '<span class="badge warn">отметьте итоги</span>' : phase === 'past' && over ? '' : left == null ? '' : over ? '<span class="badge">приём закрыт</span>' : `<span class="badge ${left <= 7 ? 'bad' : left <= 14 ? 'warn' : 'good'}">${left === 0 ? 'сегодня последний день' : `осталось ${left} дн.`}</span>`;
  const fact = (k, v, title = '') => (v ? `<div class="ct-f"${title ? ` title="${esc(title)}"` : ''}><span>${k}</span><b>${v}</b></div>` : '');
  const submitUrl = contestSubmissionUrl(x);
  const mails = (x.emails || []).map((e) => { const what = contestEmailPurpose(x, e); return `<span class="ct-email-unit">${what ? `<span class="ct-send-what">${esc(what)}:</span>` : ''}<span class="ct-mail">${esc(e)}<button class="link" data-act="copy" data-text="${esc(e)}" title="Скопировать адрес">${ic('copy')}</button></span></span>`; }).join('');
  const ids = contestBookIds(x).filter((id) => c.wbooksById[id]), sent = contestSent(x);
  const shown = forBook ? ids.filter((id) => id === forBook) : ids;
  const author = c.settings.pseudonym || '';
  const files = [x.chapters ? `первые ${x.chapters} гл.` : '', (x.formats || []).filter((f) => f !== 'pdf' || (x.formats || []).length === 1).slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  const bookRow = (id) => {
    const b = c.wbooksById[id], f = contestFit(x, b, c.today), sd = sent[id];
    const nm = contestFileName(x, b, 'text', author);
    // отправлена — тихая зелёная метка у названия (нажать — снять отметку); иначе — кнопка «Отправила», когда уже можно
    const sentPill = sd != null ? `<button class="ct-pill" data-act="contest.unsend" data-id="${x.id}" data-b="${id}" title="Снять отметку">${icx('check')}отправлена${sd ? ' ' + dm(sd) : ''}</button>` : '';
    const sentBtn = over || sd != null ? '' : `<button class="small-btn primary ct-send" data-act="contest.sent" data-id="${x.id}" data-b="${id}">Отправила</button>`;
    return `<div class="ct-book${sd != null ? ' is-sent' : ''}"><div class="ct-bt"><span class="ct-ok ${f.ok === true ? 'yes' : f.ok === false && (f.out || !x.newOnly) ? 'no' : ''}">${f.ok === true ? icx('check') : f.out || (f.ok === false && !x.newOnly) ? '!' : f.need || f.writing ? icx('timer') : '·'}</span><span><b>${esc(b.title)}</b>${sentPill}<span class="sub">${x.newOnly && (x.joinedBooks || {})[id] ? f.text.replace(/^участвую/, `участвую с ${dm(x.joinedBooks[id])}`) : f.text}</span>${nm ? `<span class="ct-fn"><span class="ct-fnh">Имена файлов по условиям</span>${fnChip(nm + '.docx', 'текст')}${fnChip(contestFileName(x, b, 'synopsis', author) + '.docx', 'синопсис')}</span>` : ''}</span></div>
      <div class="ct-bb">${over ? outcomeHtml(x, id, sd != null) : f.out ? '' : `<button class="dl" data-act="ct.dl" data-c="${x.id}" data-id="${b.id}" data-k="text" title="${x.chapters ? `Скачать первые главы (${x.chapters}) в Word` : 'Скачать текст книги в Word'}">${ic('download')}${x.chapters ? `Главы 1–${x.chapters}` : 'Текст'}</button><button class="dl" data-act="ct.dl" data-c="${x.id}" data-id="${b.id}" data-k="synopsis" title="Скачать синопсис в Word">${ic('download')}Синопсис</button>${x.newOnly && !f.ready ? '' : sentBtn}`}${forBook ? '' : `<button class="link ct-x" data-act="contest.rmBook" data-id="${x.id}" data-b="${b.id}" title="Убрать книгу с конкурса">${ic('trash')}</button>`}</div></div>`;
  };
  const free = c.wbooks.filter((b) => !ids.includes(b.id));
  const v = contestVol(x);
  return `<div class="card ct${over && phase === 'past' ? ' faded' : ''}">
    <div class="ct-head"><h3>${esc(x.name || 'Конкурс')}</h3>${badge}</div>
    <div class="ct-sub">${x.platform ? esc(x.platform) + ' · ' : ''}<select class="ct-st" data-chg="contest.st" data-id="${x.id}" aria-label="Статус">${Object.entries(CSTATUS).map(([k, w]) => opt(k, w, x.status || 'plan')).join('')}</select>${x.url ? `<a class="ct-url" href="${esc(x.url)}" target="_blank" rel="noopener">страница конкурса ↗</a>` : ''}</div>
    <div class="ct-facts">${fact('Приём работ', x.start && x.end ? `${dm(x.start)} — ${fmtDate(x.end)}` : x.end ? `до ${fmtDate(x.end)}` : '')}${fact('Итоги', x.results ? `до ${fmtDate(x.results)}` : '')}${fact(x.newOnly ? 'Минимум' : 'Объём', vol(x) + (x.startChars ? `<i>на старте от ${v(x.startChars)}</i>` : ''), x.volNote ? 'Из условий: ' + x.volNote : '')}${fact('Жанры', esc(x.genres || ''))}${fact('Отправить', esc(files))}</div>
    ${pageFailed.has(x.id) && !x.conditions ? `<div class="ct-src ct-fail">Условия со страницы не загрузились. <button class="link" data-act="ct.reload" data-id="${x.id}">Загрузить ещё раз</button> · или «Изменить» → вставьте текст страницы. ${(c.settings.direct?.proxyV || 0) < 3 ? 'Чтобы загружалось надёжно, обновите переходник: Настройки → «Обновить переходник».' : ''}</div>` : ''}
    ${x.volNote && !forBook ? `<div class="ct-src">Объём взят из условий: «${esc(x.volNote)}»</div>` : ''}
    ${x.newOnly && !forBook && !over && !ids.some((id) => !contestFit(x, c.wbooksById[id], c.today).out) ? `<div class="ct-src">Книга пишется на конкурс${x.minChars ? ` (минимум ${contestVol(x)(x.minChars)})` : ''}, подаётся законченная. Начнёте книгу — привяжите её: «участвую» появится в Планере, а когда отметите книгу завершённой — напоминание подать.</div>` : ''}
    ${submitUrl || mails ? `<div class="ct-f ct-mails"><span>Куда отправлять</span><div class="ct-delivery">${mails}${submitUrl ? `<a class="ct-submit-link" href="${esc(submitUrl)}" target="_blank" rel="noopener noreferrer">Форма заявки ↗</a>` : ''}</div></div>` : ''}
    ${phase === 'results' && shown.some((id) => id in sent) ? '<div class="ct-src">Итоги уже должны быть — отметьте, чем закончилось для книги. Когда отметите все, конкурс уйдёт в «Архив».</div>' : phase === 'wait' && shown.some((id) => id in sent) ? `<div class="ct-src">Приём закрыт, итоги — до ${fmtDate(x.results)}. В этот день напомню отметить результат.</div>` : ''}
    ${shown.length ? `<div class="ct-books">${shown.map(bookRow).join('')}</div>` : ''}
    <div class="ct-acts">${forBook || !free.length ? '' : `<select class="ct-addb" data-chg="contest.addBook" data-id="${x.id}" aria-label="Привязать книгу"><option value="">+ книга на конкурс</option>${free.map((b) => opt(b.id, b.title, '')).join('')}</select>`}<button class="link" data-act="contest.edit" data-id="${x.id}">Изменить</button>${x.conditions ? `<button class="link" data-act="contest.reparse" data-id="${x.id}">Разобрать условия заново</button>` : ''}</div>
    ${x.conditions && !forBook ? `<details class="ct-full"><summary>Описание и условия</summary>${conditionsHtml(condText(x))}</details>` : ''}
  </div>`;
}
function contestForm(c, x = {}) {
  return `<div class="c-fill"><label for="cc" style="margin-top:0">Условия со страницы конкурса</label><textarea id="cc" name="conditions" style="min-height:96px" placeholder="Откройте страницу конкурса, выделите всё (Ctrl+A), скопируйте и вставьте сюда — название, даты, площадка и объём заполнятся сами">${esc(cleanContestText(x.conditions || ''))}</textarea>
  <label for="cu">Ссылка на страницу конкурса</label><input id="cu" name="url" value="${esc(x.url || '')}" placeholder="https://litnet.com/…"><div class="small muted c-filled" id="cfilled"></div></div>
  <label for="cn">Название</label><input id="cn" name="name" value="${esc(x.name || '')}" required>
  <div class="f2"><div><label for="cp">Площадка</label><input id="cp" name="platform" list="pl" value="${esc(x.platform || '')}"><datalist id="pl">${PLATFORMS.map((p) => `<option value="${p}">`).join('')}</datalist></div>
  <div><label for="cs">Статус</label><select id="cs" name="status">${Object.entries(CSTATUS).map(([k, v]) => opt(k, v, x.status || 'plan')).join('')}</select></div></div>
  <div class="f2"><div><label for="c1">Начало</label><input id="c1" type="date" name="start" value="${x.start || ''}"></div><div><label for="c2">Окончание</label><input id="c2" type="date" name="end" value="${x.end || ''}" required></div></div>
  <label>Книги на конкурс</label><div class="checks">${c.wbooks.map((b) => `<label class="check"><input type="checkbox" name="bookIds" value="${b.id}"${contestBookIds(x).includes(b.id) ? ' checked' : ''}>${esc(b.title)}</label>`).join('') || '<span class="small muted">книг пока нет</span>'}</div>
  <div class="f2"><div><label for="c3">Итоги</label><input id="c3" type="date" name="results" value="${x.results || ''}"></div><div><label for="cg">Жанры</label><input id="cg" name="genres" value="${esc(x.genres || '')}"></div></div>
  <label for="csubmit">Ссылка для подачи заявки или рукописи</label><input id="csubmit" name="submissionUrl" type="url" value="${esc(x.submissionUrl || contestSubmissionUrl(x) || '')}" placeholder="https://…">
  <label for="ce">Куда отправлять (почта, через запятую)</label><input id="ce" name="emails" value="${esc((x.emails || []).join(', '))}">
  <div class="f3"><div><label for="cmin">Объём от</label><input id="cmin" name="minChars" inputmode="decimal" value="${contestOut(x.unit, x.minChars)}"></div><div><label for="cmax">до</label><input id="cmax" name="maxChars" inputmode="decimal" value="${contestOut(x.unit, x.maxChars)}"></div>
    <div><label for="cun">в чём</label><select id="cun" name="unit">${opt('al', 'а.л.', x.unit || 'al')}${opt('chars', 'знаках', x.unit || 'al')}</select></div></div>
  <div class="small muted">Как в условиях конкурса: если там знаки — выберите «знаках», и прогресс книги по этому конкурсу тоже будет в знаках.</div>
  <label class="check"><input type="checkbox" name="newOnly"${x.newOnly ? ' checked' : ''}>Пишу книгу на конкурс: пока пишу — «участвую», подаётся законченная книга</label>
  <div class="f2"><div><label for="cns">Первая глава не раньше</label><input id="cns" type="date" name="newSince" value="${x.newSince || ''}"></div><div></div></div>
`;
}
// вставила условия или ссылку — заполняем пустые поля (и те, что заполнили сами раньше); правку руками не трогаем
function wireContestFill(f) {
  if (!f) return;
  const $ = (id) => f.querySelector('#' + id), filled = $('cfilled');
  for (const id of ['cn', 'cp', 'c1', 'c2', 'cmin', 'cmax', 'cun', 'c3', 'cg', 'ce', 'csubmit']) $(id)?.addEventListener('input', (e) => { if (e.isTrusted) delete e.target.dataset.auto; });
  const put = (id, v) => { const el = $(id); if (!el || v == null || v === '') return false; if (el.value && !el.dataset.auto) return false; el.value = v; el.dataset.auto = '1'; return true; };
  const run = () => {
    const r = parseContest(cleanContestText($('cc').value), $('cu').value, app().ctx().today), got = [];
    if (put('cn', r.name)) got.push('название');
    if (put('cp', r.platform)) got.push('площадка');
    const d1 = put('c1', r.start), d2 = put('c2', r.end); if (d1 || d2) got.push('даты');
    if (r.unit) {
      const unitFree = !$('cmin').value && !$('cmax').value || $('cmin').dataset.auto || $('cmax').dataset.auto;
      if (unitFree) { $('cun').value = r.unit; const a = put('cmin', r.minChars != null ? contestOut(r.unit, r.minChars) : ''), b = put('cmax', r.maxChars != null ? contestOut(r.unit, r.maxChars) : ''); if (a || b) got.push('объём'); }
    }
    if (put('c3', r.results)) got.push('итоги');
    if (put('cg', r.genres)) got.push('жанры');
    if (r.emails?.length && put('ce', r.emails.join(', '))) got.push('почта');
    if (put('csubmit', r.submissionUrl)) got.push('ссылка для подачи');
    const nb = f.querySelector('[name=newOnly]');
    if (r.newOnly && nb && !nb.checked) { nb.checked = true; got.push('подаётся законченная книга'); if (r.newSince) put('cns', r.newSince); }
    filled.textContent = got.length ? `Заполнено из условий: ${got.join(', ')} — проверьте и поправьте, если нужно.` : '';
  };
  $('cc').addEventListener('input', run); $('cu').addEventListener('input', run);
  // вставила только ссылку — условия со страницы подтягиваются сами
  let timer = 0, lastUrl = '';
  const load = () => {
    const url = $('cu').value.trim();
    if (!/^https?:\/\/\S+\.\S+/.test(url) || $('cc').value.trim() || url === lastUrl) return;
    lastUrl = url; filled.textContent = 'Загружаю условия со страницы конкурса…';
    fetchPageText(url, app().ctx().settings).then((text) => {
      if ($('cu').value.trim() !== url || $('cc').value.trim()) return;
      $('cc').value = text; run();
      if (!filled.textContent) filled.textContent = 'Условия загружены — проверьте поля.';
    }).catch(() => { if ($('cu').value.trim() === url) filled.textContent = 'Страница не открылась. Откройте её, выделите всё (Ctrl+A), скопируйте и вставьте в «Условия» выше — поля заполнятся сами.'; });
  };
  $('cu').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 600); });
  load();
}
// у конкурса есть ссылка, а условий нет — один раз сами загружаем страницу и заполняем пустые поля
const pageTried = new Set(), pageFailed = new Set();
function autoConditions(x) {
  if (!x.url || x.conditions || pageTried.has(x.id)) return;
  pageTried.add(x.id);
  setTimeout(async () => {
    const c = app().ctx();
    let text; try { text = await fetchPageText(x.url, c.settings); } catch { pageFailed.add(x.id); app().rerender(); return; }
    pageFailed.delete(x.id);
    const cur = app().ctx().data.w_contests.find((i) => i.id === x.id);
    if (!cur || cur.conditions) return;
    const r = parseContest(text, cur.url, c.today), patch = { conditions: text, pv: 3 };
    for (const [k, v] of Object.entries(r)) if (v != null && v !== '' && !(Array.isArray(v) && !v.length) && (cur[k] == null || cur[k] === '' || (Array.isArray(cur[k]) && !cur[k].length))) patch[k] = v;
    await app().store.put('w_contests', { ...cur, ...patch });
    toast(`Условия конкурса «${cur.name || r.name || ''}» загружены со страницы`);
  }, 300);
}
acts['ct.reload'] = (d) => { pageTried.delete(d.id); pageFailed.delete(d.id); toast('Загружаю условия…'); };
const contestFrom = (fd) => ({ name: fd.get('name').trim(), platform: (fd.get('platform') || '').trim(), status: fd.get('status'), start: fd.get('start') || '', end: fd.get('end') || '', bookIds: fd.getAll('bookIds'), bookId: fd.getAll('bookIds')[0] || '', results: fd.get('results') || '', genres: (fd.get('genres') || '').trim(), submissionUrl: (fd.get('submissionUrl') || '').trim(), emails: String(fd.get('emails') || '').split(/[\s,;]+/).map((e) => e.trim()).filter((e) => e.includes('@')), unit: fd.get('unit') || 'al', minChars: contestIn(fd.get('unit'), fd.get('minChars')), maxChars: contestIn(fd.get('unit'), fd.get('maxChars')), conditions: cleanContestText(fd.get('conditions') || ''), url: (fd.get('url') || '').trim(), ...extrasOf(cleanContestText(fd.get('conditions') || '')), newOnly: !!fd.get('newOnly'), newSince: fd.get('newSince') || '', pv: 3 });
// когда книга начала участвовать: новые — с сегодняшнего дня, убранные — без отметки
const joinOf = (jb = {}, ids = []) => Object.fromEntries(ids.map((id) => [id, jb[id] || app().ctx().today]));
// из условий — то, чего нет в форме: имя файла, первые главы, формат, минимум на старте, откуда взят объём
const extrasOf = (t) => { const r = parseContest(t, '', app().ctx().today), o = {}; for (const k of ['fileTpl', 'chapters', 'formats', 'startChars', 'volNote']) o[k] = r[k] ?? null; return o; };
acts['plan.tab'] = (d) => { app().ui.planTab = d.v; };
acts['contest.new'] = () => wireContestFill(openSheet('Новый конкурс', contestForm(app().ctx()), async (fd) => { const v = contestFrom(fd); await app().store.put('w_contests', { id: 'c' + uid(), pv: 3, ...v, joinedBooks: joinOf({}, v.bookIds) }); toast('Конкурс добавлен'); }));
changes['contest.st'] = async (v, el) => { const x = app().ctx().data.w_contests.find((i) => i.id === el.dataset.id); await app().store.put('w_contests', { ...x, status: v }); };
changes['contest.addBook'] = async (v, el) => { if (!v) return; const x = app().ctx().data.w_contests.find((i) => i.id === el.dataset.id), ids = [...new Set([...contestBookIds(x), v])]; await app().store.put('w_contests', { ...x, bookIds: ids, bookId: ids[0], joinedBooks: { [v]: app().ctx().today, ...(x.joinedBooks || {}) } }); toast(x.newOnly ? 'Участвую — отмечено в Планере' : 'Книга на конкурсе'); };
acts['contest.rmBook'] = async (d) => { const x = app().ctx().data.w_contests.find((i) => i.id === d.id), ids = contestBookIds(x).filter((id) => id !== d.b), jb = { ...(x.joinedBooks || {}) }; delete jb[d.b]; await app().store.put('w_contests', { ...x, bookIds: ids, bookId: ids[0] || '', joinedBooks: jb }); };
// «Отправила» — по каждой книге отдельно; когда отправлены все — конкурс в статусе «Отправила»
const putSent = async (x, sentBooks) => { const all = contestBookIds(x).every((id) => id in sentBooks); await app().store.put('w_contests', { ...x, sentBooks, status: all ? 'sent' : x.status === 'sent' ? 'in' : x.status, sentAt: all ? app().ctx().today : '' }); };
acts['contest.sent'] = async (d) => { const x = app().ctx().data.w_contests.find((i) => i.id === d.id), ids = d.b ? [d.b] : contestBookIds(x); await putSent(x, { ...contestSent(x), ...Object.fromEntries(ids.map((id) => [id, app().ctx().today])) }); toast('Отмечено: отправлена'); };
acts['contest.unsend'] = async (d) => { const x = app().ctx().data.w_contests.find((i) => i.id === d.id), sb = { ...contestSent(x) }; delete sb[d.b]; await putSent(x, sb); toast('Отметка снята'); };
acts['contest.reparse'] = async (d) => {
  const c = app().ctx(), x = c.data.w_contests.find((i) => i.id === d.id);
  const conditions = cleanContestText(x.conditions || '');
  const r = parseContest(conditions, x.url || '', c.today);
  await app().store.put('w_contests', { ...x, ...r, conditions, submissionUrl: x.submissionUrl || r.submissionUrl || '', pv: 3 });
  toast('Условия разобраны заново — проверьте карточку');
};
acts['contest.edit'] = (d) => {
  const x = app().ctx().data.w_contests.find((i) => i.id === d.id);
  wireContestFill(openSheet('Конкурс', contestForm(app().ctx(), x) + `<p><button type="button" class="link danger" data-act="contest.del" data-id="${x.id}">Удалить конкурс</button></p>`, async (fd) => { const v = contestFrom(fd); await app().store.put('w_contests', { ...x, ...v, joinedBooks: joinOf(x.joinedBooks, v.bookIds) }); }));
};
acts['contest.del'] = async (d) => { if (await ask('Удалить конкурс?')) await app().store.remove('w_contests', d.id); };

// ---------- очередь ----------
function queue(c) {
  const list = [...c.data.w_queue].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const todo = list.filter((x) => !x.done), done = list.filter((x) => x.done);
  return `<div class="card list">${todo.length ? todo.map((x, i) => {
    const b = x.bookId ? c.wbooksById[x.bookId] : null;
    const fc = b && b.planChars ? forecastDate(b.history, c.today, Number(b.planChars)) : null;
    return `<div class="item"><div class="row between"><span><b>${i + 1}. ${esc(x.title)}</b></span><span class="row"><button class="link" data-act="queue.move" data-id="${x.id}" data-dir="-1" aria-label="Выше">▲</button><button class="link" data-act="queue.move" data-id="${x.id}" data-dir="1" aria-label="Ниже">▼</button></span></div>
      <div class="small muted">${b ? ic('books') + ' ' + esc(b.title) + ' · ' : ''}${x.due ? 'к ' + fmtDate(x.due) : 'без срока'}${fc ? ' · по темпу допишу к ' + fmtDate(fc) : ''}</div>
      ${x.note ? `<div class="small">${esc(x.note)}</div>` : ''}
      <div class="row"><button class="link" data-act="queue.done" data-id="${x.id}">✓ Готово</button><button class="link" data-act="queue.edit" data-id="${x.id}">Изменить</button></div></div>`;
  }).join('') : '<p class="muted small" style="margin:0">Очередь пуста.</p>'}</div>
  ${done.length ? `<details class="card"><summary>Сделано (${done.length})</summary>${done.map((x) => `<div class="item small row between"><span>✓ ${esc(x.title)}</span><button class="link" data-act="queue.undo" data-id="${x.id}">вернуть</button></div>`).join('')}</details>` : ''}`;
}
function queueForm(c, x = {}) {
  return `<label for="qt">Что писать</label><input id="qt" name="title" value="${esc(x.title || '')}" required>
  <label for="qb">Книга</label><select id="qb" name="bookId"><option value="">—</option>${c.wbooks.map((b) => opt(b.id, b.title, x.bookId)).join('')}</select>
  <label for="qd">К какому сроку</label><input id="qd" type="date" name="due" value="${x.due || ''}">
  <label for="qn">Заметка</label><textarea id="qn" name="note">${esc(x.note || '')}</textarea>`;
}
const queueFrom = (fd) => ({ title: fd.get('title').trim(), bookId: fd.get('bookId') || '', due: fd.get('due') || '', note: fd.get('note') || '' });
acts['queue.new'] = () => openSheet('В очередь', queueForm(app().ctx()), async (fd) => {
  const max = Math.max(0, ...app().ctx().data.w_queue.map((x) => x.order ?? 0));
  await app().store.put('w_queue', { id: 'q' + uid(), ...queueFrom(fd), order: max + 1, done: false });
});
acts['queue.edit'] = (d) => {
  const x = app().ctx().data.w_queue.find((i) => i.id === d.id);
  openSheet('Пункт очереди', queueForm(app().ctx(), x) + `<p><button type="button" class="link danger" data-act="queue.del" data-id="${x.id}">Удалить</button></p>`, async (fd) => { await app().store.put('w_queue', { ...x, ...queueFrom(fd) }); });
};
acts['queue.del'] = async (d) => { if (await ask('Удалить пункт?')) await app().store.remove('w_queue', d.id); };
acts['queue.done'] = (d) => { const x = app().ctx().data.w_queue.find((i) => i.id === d.id); return app().store.put('w_queue', { ...x, done: true }); };
acts['queue.undo'] = (d) => { const x = app().ctx().data.w_queue.find((i) => i.id === d.id); return app().store.put('w_queue', { ...x, done: false }); };
acts['queue.move'] = async (d) => {
  const list = [...app().ctx().data.w_queue].filter((x) => !x.done).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const i = list.findIndex((x) => x.id === d.id), j = i + Number(d.dir);
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await app().store.putMany('w_queue', list.map((x, k) => ({ ...x, order: k + 1 })));
};

export { pct };

// Галочка у дел, которые ставит само приложение (отчёты таргетологов, разбор недели): отмечается в настройках, дело исчезает
acts['pl.done'] = async (d) => {
  const a = window.__app, s0 = a.ctx().settings, t = a.ctx().today, keep = Object.fromEntries(Object.entries(s0.planDone || {}).filter(([, v]) => v >= addDays(t, -60)));
  const patch = { planDone: { ...keep, [d.k]: t } };
  if (d.k.startsWith('dweek-')) patch.direct = { ...(s0.direct || {}), weekDone: d.k.slice(6) }; // то же, что «Разобрала» в Директе
  await a.store.saveSettings(patch);
  toast('Отмечено', { undo: () => a.store.saveSettings({ planDone: keep, ...(d.k.startsWith('dweek-') ? { direct: { ...(a.ctx().settings.direct || {}), weekDone: s0.direct?.weekDone || '' } } : {}) }) });
};
