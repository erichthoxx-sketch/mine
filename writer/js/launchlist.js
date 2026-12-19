// «Запуск книги» одним экраном (12.11.2026, идея «А», её «да»): всё, что нужно для старта книги, в одном списке —
// пункты отмечаются сами по данным Мастерской, сайта, Почты, Директа и Пиратов. Чистая функция; тест — tests/launchlist.test.js.
import { litTagInfo } from '../../js/littag.js';
import { chapterList, MAIN_PF, pubMap, pubPlatforms } from './wcalc.js';

export const LAUNCH_STANDARD = 'standard';
export const LAUNCH_LITNET = 'litnet-first';
export const launchMode = (b) => b.launchMode === LAUNCH_LITNET ? LAUNCH_LITNET : LAUNCH_STANDARD;

const titleKey = (x) => String(x || '').replace(/\*/g, '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
const same = (a, b) => !!titleKey(a) && titleKey(a) === titleKey(b);
const mentionsBook = (text, title) => !!titleKey(title) && ` ${titleKey(text)} `.includes(` ${titleKey(title)} `);
const dm = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '');
const dateOf = (v) => /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(String(v || '')) ? String(v).slice(0, 10) : '';
const hasText = (t) => typeof t === 'string' && !!t.trim();

function litnetFirstChapter(b, today) {
  const chapters = chapterList(b).map((ch) => ch.title);
  // Документ задаёт порядок. У книги без документа не принимаем отметку поздней главы за старт.
  const title = chapters.find((t) => /^\s*(пролог|глава)(?=[\s.:!?—-]|$)/i.test(t)
    && (b.tabs?.some((tab) => tab.title === t && tab.counted !== false) || /^\s*(пролог|глава[\s.]+(?:0?1|первая))(?=[\s.:!?—-]|$)/i.test(t)));
  const pub = title ? pubMap(b)[title]?.[MAIN_PF] : null;
  const date = dateOf(pub?.date);
  const litnet = pubPlatforms(b).includes(MAIN_PF);
  const hint = pub?.past ? `${title} — отмечена как выложенная ранее`
    : date && pub.planned && date <= today ? `${title} — план на ${dm(date)}; публикация не подтверждена`
    : date && (pub.planned || date > today) ? `${title} — запланирована на ${dm(date)}`
    : date ? `${title} — отмечена как выложенная ${dm(date)}`
    : !litnet ? 'добавьте Литнет в плитке «О книге»'
    : title ? `${title}: поставьте дату в плане выкладки на Литнете`
    : 'укажите пролог или первую главу и дату её выкладки на Литнете';
  return { k: 'plan', ok: !!date || !!pub?.past, text: 'Первая глава на Литнете', hint, to: `/book/${b.id}`, ...(litnet ? { action: 'pub.mark', chapter: title || '' } : {}) };
}

function mailStatus(mailQueue, mailSent, title, today, litnet) {
  // История ограничена по времени. Пустая история не доказывает, что письмо никогда не отправляли.
  const matches = (m) => mentionsBook(m.subject || m.title, title);
  const sent = mailSent.filter(matches).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const confirmed = sent.find((m) => Number(m.n ?? m.sent) > 0);
  const queued = mailQueue.filter(matches).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))[0];
  if (confirmed) {
    const date = dateOf(confirmed.at);
    return { ok: true, hint: date ? `есть запись об отправке ${dm(date)}` : 'есть запись об отправке' };
  }
  if (queued) {
    const date = dateOf(queued.at);
    return { ok: true, hint: date && date > today ? `в очереди на ${dm(date)}; ещё не отправлено`
      : date ? `в очереди на ${dm(date)}; отправка не подтверждена` : 'в очереди; отправка не подтверждена' };
  }
  if (sent.some((m) => (m.n ?? m.sent) != null && Number(m.n ?? m.sent) === 0)) return { ok: false, hint: 'последняя запись в Почте: отправлено 0 писем' };
  return { ok: false, hint: litnet ? 'нет подтверждения отправки; для старта на Литнете не требуется' : 'нет подтверждения отправки или письма в очереди · Сайт → Почта' };
}

// site — данные сайта; undefined, пока не загрузились, null при недоступности.
export function launchChecklist({ book: b, site, settings = {}, campaigns = [], contests = [], mailQueue = [], mailSent = [], piracy = [], today }) {
  const mode = launchMode(b), litnet = mode === LAUNCH_LITNET;
  const sb = site?.books?.find((x) => same(x.title, b.title));
  const pubDates = Object.values(b.pub || {}).flatMap((ch) => Object.values(ch || {}).map((p) => p?.date)).filter(Boolean).sort();
  const first = b.publishStart || pubDates[0] || '';
  const ad = campaigns.filter((k) => !k.oneOff && String(k.name || '').toLowerCase().includes(String(b.title || '').toLowerCase().slice(0, 12)) && (!k.end || k.end >= today));
  const lt = litTagInfo(settings, today);
  const mail = mailStatus(mailQueue, mailSent, b.title, today, litnet);
  const myPir = piracy.filter((f) => f.bookId === b.id && !['gone', 'skip'].includes(f.status));
  const annotation = hasText(b.svc?.annotation) || hasText(b.promo?.annotation), hook = hasText(b.legend?.idea?.logline);
  const unknownSite = site === undefined ? 'проверяю сайт…' : 'не удалось проверить сайт';
  const siteStatus = site == null ? unknownSite : !sb ? 'нет в каталоге сайта' : sb.hidden ? 'скрыта от читательниц' : 'по данным сайта, видна читательницам';
  const fragStatus = site == null ? unknownSite : !sb ? 'нет страницы книги на сайте'
    : sb.frag && sb.hidden ? 'добавлен, но страница скрыта' : sb.frag ? (b.siteFragUpto ? `доступен до «${b.siteFragUpto}»` : 'добавлен на открытую страницу') : 'плитка «Сайт» → «Бесплатный фрагмент»';
  const launchLink = litnet ? /^https:\/\/(?:www\.)?litnet\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?book\/[^/?#]+/i.test(String(b.direct?.link || '').trim()) : !!b.direct?.link;
  const required = [
    ...(litnet ? [
      { k: 'title', ok: hasText(b.title), text: 'Название книги', hint: hasText(b.title) ? 'указано в карточке' : 'плитка «О книге» → название', to: `/book/${b.id}` },
      { k: 'cover', ok: hasText(b.cover), text: 'Обложка', hint: hasText(b.cover) ? 'добавлена в карточку' : 'загрузите обложку вверху карточки книги', to: `/book/${b.id}` },
      litnetFirstChapter(b, today),
    ] : [
      { k: 'plan', ok: !!first, text: 'График выкладки', hint: first ? `в плане с ${dm(first)}` : 'поставьте дату первой главы — от неё считаются письмо и реклама', to: `/book/${b.id}` },
    ]),
    { k: 'link', ok: launchLink, text: 'Ссылка на книгу на Литнете', hint: launchLink ? 'указана; наличие ссылки не подтверждает публикацию' : litnet ? 'добавьте в «О книге», когда Литнет выдаст ссылку' : 'плитка «О книге» → ссылка: нужна сайту, рекламе и претензиям пиратам', to: `/book/${b.id}` },
    { k: 'texts', ok: annotation && hook, text: 'Аннотация и крючок', hint: annotation ? (hook ? 'записаны' : 'нет крючка — Легенда → Идея') : 'нет аннотации — вкладка «Аннотация» в Документе', to: `/legend/${b.id}` },
  ];
  const channels = [
    { k: 'site', ok: site == null ? null : !!sb && !sb.hidden, text: 'Страница книги на сайте', hint: siteStatus, to: '/site' },
    { k: 'frag', ok: sb ? !!sb.frag && !sb.hidden : null, text: 'Бесплатный фрагмент на сайте', hint: fragStatus, to: `/book/${b.id}` },
    { k: 'mail', ...mail, text: 'Письмо подписчицам о старте', to: '/site/mail' },
    { k: 'tag', ok: !!lt && !lt.late, text: 'Метка Литнета на сайте и в рекламе', hint: lt ? (lt.late ? 'истекла — обновите' : `действует до ${dm(lt.until)}`) : 'Сайт → «Новая метка»', to: '/site' },
    { k: 'ads', ok: ad.length > 0, text: 'Реклама', hint: ad.length ? ad.map((k) => k.name).slice(0, 2).join(', ') : 'кампании на эту книгу пока нет — Директ или таргетолог', href: '../direct/' },
  ];
  const later = [
    { k: 'spoil', ok: (b.direct?.spoilers || []).length > 0, soft: true, text: 'Что нельзя раскрывать в рекламе', hint: (b.direct?.spoilers || []).length ? 'записано' : 'Маркетинг → книга → «Для таргета»: приложение будет предупреждать', to: `/mk/${b.id}` },
    { k: 'contest', ok: contests.length > 0, soft: true, text: 'Конкурсы', hint: contests.length ? `участвует: ${contests.length}` : 'подходящих конкурсов не выбрано', to: '/marketing/contests' },
    { k: 'pir', ok: !!settings.piracy?.at && !myPir.length, soft: true, text: 'Пираты', hint: myPir.length ? `найдено копий: ${myPir.length} — отправьте претензии` : settings.piracy?.at ? 'копий нет, поиск идёт' : 'поиск ещё не запускался', to: '/marketing/piracy' },
  ];
  const items = [...required, ...channels.map((x) => litnet ? { ...x, soft: true } : x), ...later];
  const main = items.filter((x) => !x.soft && x.ok !== null);
  const unknown = items.some((x) => !x.soft && x.ok === null);
  return { mode, items, done: main.filter((x) => x.ok).length, total: main.length, next: main.find((x) => !x.ok) || null, unknown };
}

// Календарь запуска (13.11.2026, её «да»): главы, старт подписки, письма, реклама, конкурсы и скидки книги — одной лентой по дням.
// Окно: неделя назад и 60 дней вперёд от сегодня. Чистая функция.
export function launchTimeline({ book: b, site = null, campaigns = [], contests = [], mailQueue = [], days = [], today, discountId = null, back = 7, ahead = 60 }) {
  const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const from = add(today, -back), to = add(today, ahead), ev = [], put = (date, kind, text, extra = {}) => { if (date && date >= from && date <= to) ev.push({ date, kind, text, ...extra }); };
  // главы: по дню — один пункт («Пролог и Глава 1»), площадки — через запятую
  const ch = {};
  for (const [name, plats] of Object.entries(pubMap(b))) for (const [pl, p] of Object.entries(plats || {})) {
    const d = dateOf(p?.date);
    if (!d || p.past) continue;
    const planned = !!p.planned || d > today;
    const x = (ch[`${d}:${planned ? 'plan' : 'marked'}`] ||= { d, names: new Set(), plats: new Set(), planned });
    x.names.add(name); x.plats.add(pl);
  }
  for (const x of Object.values(ch)) { const n = [...x.names]; put(x.d, 'chapter', n.length > 2 ? `${n[0]} … ${n[n.length - 1]} (${n.length})` : n.join(' и '), { sub: [...x.plats].join(', '), planned: x.planned }); }
  const sb = site ? (site.books || []).find((x) => same(x.title, b.title)) : null, sub = b.subStart || sb?.startDate || '';
  put(sub, 'sub', 'Старт подписки', { sub: sb?.startPrice ? `цена на старте ${sb.startPrice} ₽` : '' });
  const key = String(b.title || '').toLowerCase().slice(0, 12);
  for (const m of mailQueue) if (m.at && mentionsBook(m.subject || m.title, b.title)) put(dateOf(m.at), 'mail', 'Письмо подписчицам', { sub: m.subject || '', planned: true });
  for (const k of campaigns) { if (k.oneOff || !String(k.name || '').toLowerCase().includes(key)) continue; put(k.start, 'ad', `Реклама: старт`, { sub: k.name }); put(k.end, 'ad', `Реклама: конец`, { sub: k.name }); }
  for (const x of contests) { put(x.end, 'contest', `Конкурс: конец приёма`, { sub: x.name }); put(x.results, 'contest', `Конкурс: итоги`, { sub: x.name }); }
  for (const d of days) for (const e of d.events || []) if (e.type === 'discount' && (!e.bookId || e.bookId === discountId)) put(d.date, 'discount', 'Скидка', { sub: e.text || '' });
  ev.sort((x, y) => x.date.localeCompare(y.date) || x.kind.localeCompare(y.kind));
  return ev;
}
