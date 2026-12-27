import { historyReview } from './piracy-history.js';
import { claimAllowed, groupEvidence, publicEvidenceUrl, exactEvidenceKey } from './piracy-evidence.js';
// «Защита от пиратов» (11.11.2026, владелица: «автоматический и бесплатный поиск сливов, сразу почта пиратов, досудебка»).
// Чистые функции: что искать, как разобрать выдачу поисковика, что считать пиратской копией, чьи почты брать,
// тексты писем (сайту → хостингу → поисковикам) и какое действие следующее. Сеть — в piracyscan.js.
// Юридические ссылки в письмах — ГК РФ ст. 1229, 1252, 1253.1, 1270, 1301 и ст. 15.7 закона 149-ФЗ. Это шаблон, а не консультация юриста.
import { addDays } from '../../js/calc.js';

// свои и нейтральные сайты: магазины, соцсети, каталоги, сами поисковики — не пираты
export const LEGIT = ['litnet.com', 'litres.ru', 'litgorod.ru', 'litmarket.ru', 'lanafreitag.ru', 'author.today', 'bookriver.ru', 'prodaman.ru', 'neobook.org', 'ridero.ru', 'mybook.ru',
  'bookmate.ru', 'bookmate.com', 'livelib.ru', 'fantlab.ru', 'goodreads.com', 'labirint.ru', 'ozon.ru', 'wildberries.ru', 'chitai-gorod.ru', 'book24.ru', 'storytel.com', 'zvukislov.ru',
  't.me', 'telegram.org', 'vk.com', 'vk.ru', 'ok.ru', 'dzen.ru', 'youtube.com', 'youtu.be', 'pinterest.com', 'pinterest.ru', 'instagram.com', 'facebook.com', 'tiktok.com', 'x.com', 'twitter.com',
  'yandex.ru', 'ya.ru', 'google.com', 'google.ru', 'bing.com', 'microsoft.com', 'duckduckgo.com', 'mojeek.com', 'startpage.com', 'brave.com', 'jina.ai', 'wikipedia.org', 'github.io', 'github.com', 'apple.com', 'amazon.com', 'w3.org'];
// известные пиратские библиотеки — подсказка (совпадение по началу имени сайта)
export const PIRATE_HINT = /flibusta|coollib|litmir|readli|libking|topliba|knigogo|bookscafe|rulit|libcat|loveread|librebook|mir-?knig|litportal|royallib|ladylib|avidreaders|4italka|knizhnik|bookzip|e-reading|booksee|fb2|epub|litlife|aldebaran|bookfor|ruslib|libfox|libs\.ru|knigi-?online|romanbook|bookinbook|iknigi|kniga-?online|profilib|lit-?era|mybrary|chitat|read-?book|online-?knigi|booksonline|knigavuhe|akniga/i;
export const PIRATE_WORDS = /скачать|fb2|epub|бесплатно|читать\s+(?:книгу|онлайн|полностью)|полностью|без регистрации|торрент|полная версия/i;

export const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
export const plainTitle = (t) => String(t || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
export function hostOf(url) { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }
export const isLegit = (host, extra = []) => [...LEGIT, ...extra].some((d) => host === d || host.endsWith('.' + d));

// запросы на книгу: «читать онлайн бесплатно» и «скачать fb2» — читалки и файлы; с 15.11.2026 (её просьба: «максимально полный поиск везде»)
// ещё «читать полностью», форматы файлов и просто название с фамилией — так находятся сайты-сборники, которые не пишут «бесплатно»
export function searchQueries(title, author = '') {
  const t = plainTitle(title), a = String(author || '').trim().split(/\s+/).pop() || '';
  return [`"${t}" ${a} читать онлайн бесплатно`, `"${t}" ${a} скачать fb2`, `"${t}" ${a} читать полностью`, `"${t}" ${a} epub txt pdf`, `"${t}" ${a}`].map((q) => q.replace(/\s+/g, ' ').trim());
}
// поисковики (бесплатно, без ключей) — по очереди, пока один не ответит
export const ENGINES = [
  ['Startpage', (q) => 'https://www.startpage.com/do/search?q=' + encodeURIComponent(q)],
  ['DuckDuckGo', (q) => 'https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q)],
  ['Brave', (q) => 'https://search.brave.com/search?q=' + encodeURIComponent(q)],
];

// ссылка из выдачи: поисковики заворачивают адрес (duckduckgo.com/l/?uddg=…, bing.com/ck/a?…&u=a1<base64>) — разворачиваем
export function unwrap(url) {
  let u = String(url || '').replace(/&amp;/g, '&').trim();
  if (u.startsWith('//')) u = 'https:' + u;
  try {
    const x = new URL(u), h = x.hostname;
    if (/duckduckgo\.com$/.test(h) && x.searchParams.get('uddg')) return x.searchParams.get('uddg');
    if (/bing\.com$/.test(h) && x.searchParams.get('u')) {
      const b = x.searchParams.get('u').replace(/^a1/, '').replace(/-/g, '+').replace(/_/g, '/');
      try { const d = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary'); if (/^https?:\/\//.test(d)) return d; } catch { /* не base64 */ }
    }
    return /^https?:$/.test(x.protocol) ? x.href : '';
  } catch { return ''; }
}
// Выдача → [{ url, host, title, snip }]: понимает и разметку «[заголовок](ссылка)», и HTML (<a href>)
export function parseResults(text) {
  const src = String(text || ''), out = [], seen = new Set();
  const push = (raw, title, at) => {
    const url = unwrap(raw), host = hostOf(url);
    if (!host) return;
    const t0 = String(title || '').replace(/<[^>]+>/g, '').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (seen.has(url)) { const o = out.find((x) => x.url === url); if (o && t0.length > o.title.length && !/^!\[|^https?:/.test(t0)) o.title = t0; return; }
    seen.add(url);
    const near = src.slice(Math.max(0, at - 120), at + 500).replace(/<[^>]+>/g, ' ').replace(/\]\([^)]*\)/g, ' ').replace(/[[\]*_#>]/g, ' ').replace(/\s+/g, ' ').trim();
    out.push({ url, host, title: String(title || '').replace(/<[^>]+>/g, '').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200), snip: near.slice(0, 500) });
  };
  for (const m of src.matchAll(/\[([^\]]{0,300})\]\(\s*<?((?:https?:)?\/\/[^)\s>]+)>?[^)]*\)/g)) push(m[2], m[1], m.index);
  for (const m of src.matchAll(/<a\b[^>]*\bhref="((?:https?:)?\/\/[^"]+)"[^>]*>([\s\S]{0,300}?)<\/a>/gi)) push(m[1], m[2], m.index);
  return out;
}
// Пиратская ли это копия именно этой книги: чужой сайт + название книги в заголовке или рядом
export function judge(r, title, author = '', ignore = []) {
  if (!r?.host || isLegit(r.host, ignore)) return null;
  const t = norm(plainTitle(title)), hay = norm(r.title + ' ' + r.snip + ' ' + decodeURIComponentSafe(r.url));
  if (!t || !hay.includes(t)) return null;
  const a = norm(String(author).split(/\s+/).pop() || '');
  const known = PIRATE_HINT.test(r.host), words = PIRATE_WORDS.test(r.title + ' ' + r.snip), byAuthor = !!a && hay.includes(a);
  // название есть, а ни фамилии, ни «читать/скачать бесплатно» — это не копия книги (обзор, упоминание)
  if (!byAuthor && !words) return null;
  // sure — уверенно пират; без фамилии автора может оказаться одноимённая чужая книга — «проверьте»
  return { ...r, sure: byAuthor || known, why: [known ? 'известная пиратская библиотека' : '', words ? 'предлагает читать или скачать бесплатно' : '', byAuthor ? 'автор указан' : 'автор не указан — проверьте, ваша ли книга'].filter(Boolean).join(' · ') };
}
function decodeURIComponentSafe(u) { try { return decodeURIComponent(u); } catch { return u; } }
export const findId = (url) => 'p' + [...String(url)].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7).toString(36).replace('-', 'm');

// ---------- чьи почты ----------
const BAD_MAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|sentry|example\.|wixpress|@\dx|noreply|no-reply|domain\.com|email\.com/i;
export function emailsIn(text) {
  const s = String(text || '').replace(/\s*(?:\[at\]|\(at\)|\(собака\)|\[собака\])\s*/gi, '@').replace(/\s*(?:\[dot\]|\(dot\)|\(точка\))\s*/gi, '.');
  return [...new Set((s.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi) || []).map((x) => x.toLowerCase().replace(/\.$/, '')).filter((x) => !BAD_MAIL.test(x) && x.length < 80))];
}
// RDAP (открытые сведения о домене или адресе сервера): название, почта для жалоб
export function rdapInfo(j) {
  const out = { name: '', emails: [], abuse: [] };
  const walk = (ents = [], depth = 0) => {
    for (const e of ents) {
      const v = e.vcardArray?.[1] || [], roles = e.roles || [];
      const fn = v.find((x) => x[0] === 'fn')?.[3] || '', mails = v.filter((x) => x[0] === 'email').map((x) => String(x[3] || '').toLowerCase()).filter(Boolean);
      if (roles.includes('registrar') && fn && !out.name) out.name = fn;
      if (roles.includes('abuse')) out.abuse.push(...mails); else out.emails.push(...mails);
      if (e.entities && depth < 3) walk(e.entities, depth + 1);
    }
  };
  walk(j?.entities);
  if (!out.name) out.name = j?.name || '';
  out.abuse = [...new Set(out.abuse)]; out.emails = [...new Set(out.emails.filter((m) => !out.abuse.includes(m)))];
  return out;
}
// Cloudflare прячет настоящий хостинг и почту не читает — у него только форма жалобы
export const CF_FORM = 'https://abuse.cloudflare.com/';
export const isCloudflare = (name = '', mails = []) => /cloudflare/i.test(name) || mails.some((m) => /cloudflare/i.test(m));
// Сеть IP может оказаться CDN или прокси, а не сервером с контентом.
// В таком случае нельзя называть её хостингом и автоматически направлять туда претензию.
export const isProxyNetwork = (name = '', mails = []) =>
  /cloudflare|ddos.?guard|akamai|fastly|imperva|incapsula|sucuri|cloudfront|amazon cloudfront|bunnycdn|quic.?cloud|gcore|stormwall|stackpath/i
    .test([name, ...(mails || [])].join(' '));
// Только адреса оператора IP из RDAP IP; RDAP домена = регистратор и всегда отдельный канал.
// Старые записи без ip требуют повторного определения, а адрес, совпавший с регистратором,
// нельзя автоматически считать почтой хостинга.
export function hostContactRoute(ct = {}) {
  const host = [...new Set((ct.host || []).map((x) => String(x).toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))];
  const reg = new Set((ct.reg || []).map((x) => String(x).toLowerCase()));
  if (!ct.ip || !ct.v || ct.v < 2) return { to: [], kind: 'stale', reason: 'Контакты собраны старым способом — обновите сведения об IP и регистраторе.' };
  if (ct.proxy || ct.cf || isProxyNetwork(ct.hostName, host))
    return { to: [], kind: 'proxy', reason: 'IP принадлежит CDN/прокси: настоящий хостинг не подтвержден. Используйте форму жалоб посредника или найдите origin-провайдера.' };
  const clean = host.filter((x) => !reg.has(x));
  if (!clean.length) return { to: [], kind: host.length ? 'overlap' : 'missing',
    reason: host.length ? 'Адрес оператора IP совпал с регистратором домена. Нельзя уверенно определить получателя — проверьте вручную.' : 'Почта оператора IP не найдена. Регистратору претензию за хостинг не отправляем.' };
  return { to: clean.slice(0, 2), kind: 'network', reason: 'Это abuse-контакт оператора сети IP, а не гарантированно хостинг с файлами сайта.' };
}
// страницы сайта, где обычно лежит почта для правообладателей
export const CONTACT_PATHS = ['', '/abuse', '/dmca', '/copyright', '/pravoobladatelyam', '/contacts', '/contact', '/feedback'];

// ---------- письма ----------
const me = (m = {}) => ({ name: String(m.name || '').trim() || '[ФИО по паспорту]', email: String(m.email || '').trim() || '[ваша почта]', pen: String(m.pen || '').trim() });
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
const proof = (book) => (book?.link ? `Произведение опубликовано мной на портале Литнет: ${book.link}` : 'Произведение опубликовано мной на портале Литнет.');
// 1. Сайту — сразу досудебная претензия (11.11.2026, владелица: «намного жёстче — сразу досудебную претензию и без моих ФИО»).
// Подпись — псевдоним: автор вправе выступать под вымышленным именем (ст. 1265 ГК РФ), а автором считается тот, кто указан на произведении (ст. 1257 ГК РФ).
const pen = (m = {}) => String(m.pen || '').trim() || 'Автор';
const mail = (m = {}) => String(m.email || '').trim();
export function letterSite(f, book, m, today) {
  const w = pen(m), t = plainTitle(book?.title || f.title), e = mail(m);
  const url = publicEvidenceUrl(f.url);
  // A finding-specific, owner-recorded original takes precedence over book metadata.
  const original = [f.evidence?.original, book?.link].map(publicEvidenceUrl)
    .find(v => v && exactEvidenceKey(v) !== exactEvidenceKey(url));
  const recordedDate = stamp => typeof stamp === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(stamp)
    && Number.isFinite(Date.parse(stamp)) && stamp.slice(0,10) <= today;
  const evidenceDate = f.ownerEvidence?.at;
  const verified = recordedDate(evidenceDate) && ['full','paid'].includes(f.ownerEvidence?.kind);
  const legacy = !verified && f.sure === true && f.via === 'manual' && !!f.sentAt && ['sent','host','search'].includes(f.status);
  const finding = verified
    ? `При проверке ${dmy(evidenceDate.slice(0,10))} я обнаружила на вашем ресурсе ${f.ownerEvidence.kind === 'full' ? 'полную копию произведения' : 'платную главу произведения'}, размещенную без моего согласия.`
    : legacy ? 'На указанной странице ранее было выявлено размещение моего произведения без моего согласия. Заявляю требование в отношении указанного адреса.'
      : 'Получены сведения о возможном размещении моего произведения на указанной странице без моего согласия. Прошу проверить их и устранить нарушение, если оно имеется.';
  // Search metadata and an owner confirmation are not an archived page. Only the
  // separately saved owner screenshot, with a matching image header, is mentioned.
  const shot = f.ownerScreenshot, image = typeof shot?.data === 'string' && shot.data.length <= 615000
    && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(shot.data);
  let screenshot = false;
  if (image && recordedDate(shot.at)) {
    try {
      const prefix = atob(shot.data.split(',')[1].slice(0,16));
      screenshot = shot.data.startsWith('data:image/png;') && prefix.startsWith('\x89PNG\r\n\x1a\n')
        || shot.data.startsWith('data:image/jpeg;') && prefix.startsWith('\xff\xd8\xff')
        || shot.data.startsWith('data:image/webp;') && prefix.startsWith('RIFF') && prefix.slice(8,12) === 'WEBP';
    } catch { /* malformed or unavailable screenshot: make no claim */ }
  }
  return { subject: `ДОСУДЕБНАЯ ПРЕТЕНЗИЯ: ${verified || legacy ? 'незаконное размещение произведения' : 'возможное нарушение прав на произведение'} «${t}» на ${f.host}`, body: `Владельцу и администрации сайта ${f.host}

ДОСУДЕБНАЯ ПРЕТЕНЗИЯ
о нарушении исключительного права на произведение

Я, ${w}, — автор и правообладатель литературного произведения «${t}». Произведение обнародовано под этим именем (ст. 1257, 1265 ГК РФ).
${original ? 'Официальная публикация: ' + original : 'Официальную ссылку могу уточнить по запросу.'}

${finding}
Адрес страницы: ${url || 'не указан'}${screenshot ? '\nСнимок указанной страницы сохранен в моих материалах.' : ''}

Разрешения на размещение и распространение произведения вашему ресурсу я не предоставляла. Мне неизвестно о каком-либо законном основании для такого использования. В силу ст. 1229, 1259 и 1270 ГК РФ использование произведения без согласия правообладателя допускается только в предусмотренных законом случаях. При наличии законного основания прошу указать его и представить подтверждение.

ТРЕБУЮ:
1. В течение 24 часов с момента получения претензии прекратить незаконное использование произведения на вашем ресурсе: удалить с указанной страницы нарушающие исключительное право материалы, в том числе неразрешенный текст, файлы для скачивания и ссылки, предоставляющие доступ к незаконным копиям (ст. 1252 ГК РФ).
2. Не допускать повторного размещения и распространения произведения без законного основания.
3. Сообщить об исполнении требований ответом на это письмо.

При неисполнении требований в указанный срок оставляю за собой право без дополнительного предупреждения направить жалобы хостинг-провайдеру и в поисковые системы об ограничении доступа к незаконным материалам и исключении нарушающих адресов из выдачи, а также обратиться в суд за защитой исключительного права, в том числе с требованиями о пресечении нарушения, взыскании компенсации в соответствии со ст. 1301 и 1252.1 ГК РФ и судебных расходов при наличии оснований. Ограничение доступа к нарушающему контенту возможно в установленном законом порядке (ст. 15.2 Федерального закона № 149-ФЗ).

${dmy(today)}
${w}, автор и правообладатель${e ? '\n' + e : ''}` };
}
// 2. Оператору IP-сети / подтвержденному хостингу. Не выдаём регистратора за хостинг.
export function letterHost(f, book, m, today, { verifiedHost = false } = {}) {
  const w = pen(m), t = plainTitle(book?.title || f.title), e = mail(m);
  // Пишем прямо, когда автор проверила: получатель хранит копию на своих серверах.
  // Для RDAP/IP-контакта без проверки не выдаём оператора сети за хостера.
  const ruIntro = verifiedHost
    ? `На обслуживаемом вами хостинге размещена незаконная копия литературного произведения «${t}» (автор — ${w}) на сайте ${f.host}. Вы предоставляете серверные мощности, на которых хранится и распространяется этот материал без моего разрешения.`
    : `На сайте ${f.host} без согласия правообладателя размещено литературное произведение «${t}» (автор — ${w}). Ваш контакт указан для сети, обслуживающей IP-адрес сайта. Если вы предоставляете только прокси/сетевую инфраструктуру, прошу передать обращение надлежащему хостинг-провайдеру или сообщить его abuse-контакт.`;
  const ruRequest = verifiedHost
    ? 'ТРЕБУЮ без промедления удалить незаконно размещенную копию произведения, включая главы, ознакомительные фрагменты и файлы для скачивания, либо прекратить доступ к указанным материалам с ваших серверов. Прошу письменно подтвердить принятые меры.'
    : 'Если вы непосредственно размещаете материалы, прошу удалить незаконную копию или ограничить доступ к указанной странице. Если вы не хостинг-провайдер, прошу переслать уведомление ответственному лицу или сообщить, куда направить требование.';
  const enRequest = verifiedHost
    ? 'Your hosting infrastructure stores and serves this unauthorised copy. Please remove the infringing material or disable access to it, including all chapters, preview excerpts and downloadable files, and confirm your action.'
    : 'If you host the infringing material, please remove or disable access to it. If you only provide network or proxy services, please forward this report to the origin host or provide its abuse contact.';
  return { subject: `Abuse / copyright infringement: ${f.host}`, body: `Здравствуйте.

${ruIntro}
Страница с нарушением: ${f.url}
${proof(book)}

${f.sentAt ? `${dmy(f.sentAt)} владельцу сайта направлена досудебная претензия — она не исполнена, произведение не удалено.` : 'Работающих контактов владельца на сайте нет.'}

${ruRequest}

—
Hello. The website ${f.host} distributes the copyrighted book "${t}" by ${w} without the author's permission.
Infringing URL: ${f.url}
${book?.link ? `Original (authorised) publication: ${book.link}\n` : ''}I am the author and the sole copyright holder. I have a good faith belief that this use is not authorised by the copyright owner, its agent, or the law. The information in this notice is accurate. ${enRequest}

${w}, author and copyright holder${e ? '\n' + e : ''}
${dmy(today)}` };
}
// 3. Официальное заявление по ст. 15.7 закона 149-ФЗ (закон требует паспортные данные — владелица вписывает их сама перед отправкой)
export function letterFormal(f, book, m, today) {
  const w = me(m), t = plainTitle(book?.title || f.title);
  return { subject: `Заявление правообладателя о нарушении авторских прав (ст. 15.7 закона № 149-ФЗ) — ${f.host}`, body: `Владельцу сайта ${f.host}

ЗАЯВЛЕНИЕ
о нарушении авторских прав (ст. 15.7 Федерального закона от 27.07.2006 № 149-ФЗ)

1. Правообладатель: ${w.name}, паспорт [серия, номер, кем и когда выдан], почта: ${w.email}, телефон: [телефон].
2. Объект авторских прав: литературное произведение «${t}»${w.pen ? `, опубликовано под псевдонимом ${w.pen}` : ''}. ${proof(book)}
3. Адрес страницы, где произведение размещено без моего разрешения: ${f.url}
4. Исключительное право на произведение принадлежит мне как автору (ст. 1228, 1229, 1255 ГК РФ).
5. Разрешения на размещение произведения или любой его части на сайте ${f.host} я не давала.
6. Даю согласие на обработку моих персональных данных для рассмотрения этого заявления.

Требую в течение 24 часов с момента получения заявления полностью удалить произведение с сайта — весь текст и любые его части, включая ознакомительные фрагменты.

${dmy(today)}
${w.name}` };
}
export const mailto = (to, l) => `mailto:${encodeURIComponent([].concat(to).join(','))}?subject=${encodeURIComponent(l.subject)}&body=${encodeURIComponent(l.body)}`;
// куда жаловаться, чтобы страницу убрали из поиска
export const SEARCH_FORMS = [['Google — убрать из поиска', 'https://reportcontent.google.com/forms/dmca_search'], ['Яндекс — сообщить о нарушении', 'https://yandex.ru/support/abuse/ru/troubleshooting/copyright']];
export const archiveUrl = (url) => 'https://web.archive.org/save/' + url;

// ---------- что делать дальше ----------
export const WAIT_SITE = 3, WAIT_HOST = 5; // дней ждём ответа сайта и хостинга
// status: new → sent (написала сайту) → host (написала хостингу) → search (подала в поисковики) | gone (удалено) | skip (не пират)
export function nextStep(f, today) {
  if (f.status === 'gone' || f.status === 'skip') return null;
  // «Нет, висит» — неделю не спрашиваем снова, даже если проверка опять решит, что страница пропала
  const still = f.stillAt && addDays(f.stillAt.slice(0, 10), 7) > today;
  if (f.goneMaybe && f.status !== 'new' && !still) return { k: 'confirm', text: 'Похоже, удалили — проверьте и отметьте', due: today };
  // An independently recorded contact or reply needs explicit review, never automatic escalation.
  if (historyReview(f)) return { k: 'history', text: 'Обращение уже зарегистрировано — проверить историю', due: '', wait: true };
  if (!f.status || f.status === 'new') return { k: 'site', text: 'Написать сайту', due: (f.foundAt || today).slice(0, 10) };
  if (f.status === 'sent') { const d = addDays((f.sentAt || today).slice(0, 10), WAIT_SITE); return { k: 'host', text: d <= today ? 'Сайт не ответил — написать хостингу' : `Ждём ответа сайта до ${dmy(d).slice(0, 5)}`, due: d, wait: d > today }; }
  if (f.status === 'host') { const d = addDays((f.hostAt || today).slice(0, 10), WAIT_HOST); return { k: 'search', text: d <= today ? 'Хостинг не ответил — убрать из поиска' : `Ждём хостинг до ${dmy(d).slice(0, 5)}`, due: d, wait: d > today }; }
  // после поисковиков — Литнет: у него соглашение с ассоциацией правообладателей, он добивается удаления сам (16.11.2026, её просьба)
  if (!f.litnetAt) return { k: 'litnet', text: 'Пожаловаться Литнету', due: today };
  return { k: 'done', text: 'Жалобы поданы — ждём', due: '', wait: true };
}

// Форма Литнета «Пиратские ресурсы» (litnet.com/ru/info/spravka-avtoram → «Защита от пиратства»): поля — ID автора (только цифры), название книги,
// псевдоним на сайте, ссылки на пиратские страницы. Ссылка открывает форму уже заполненной (поля Google-формы, проверено 16.11.2026).
export const LITNET_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSeL4CUsTRw71HUKIGE_KcX27GiYvLLastqg3CIfZJNbWdXgkg/viewform';
export function litnetFormUrl({ authorId = '', title = '', pen = '', urls = [] }) {
  const q = new URLSearchParams({ usp: 'pp_url' });
  if (authorId) q.set('entry.1095341742', String(authorId).replace(/\D/g, ''));
  if (title) q.set('entry.147382409', plainTitle(title));
  if (pen) q.set('entry.1824436130', pen);
  if (urls.length) q.set('entry.1437517371', urls.join('\n'));
  return LITNET_FORM + '?' + q.toString();
}
// Публичная подтвержденная страница автора (Литнет). Это резервный вариант именно
// для псевдонима Лана Фрейтаг, а не произвольный ID любого автора.
export const LANA_LITNET_PROFILE = 'https://litnet.com/ru/lana-freitag-u11343252';
export function authorIdOf(text, pen = '') {
  const t = String(text || '').trim();
  if (/^\d{3,}$/.test(t)) return t;
  // Вставленный пользователем URL профиля.
  const profile = /^https?:\/\/(?:www\.)?litnet\.com\/[a-z]{2}\/[a-z0-9-]+-u(\d{3,})(?:[/?#].*)?$/i.exec(t);
  if (profile) return profile[1];
  const p = norm(pen);
  const lines = t.split('\n');
  const re = /(?:https?:\/\/)?(?:www\.)?litnet\.com\/[a-z]{2}\/[a-z0-9-]+-u(\d{3,})\b/gi;
  const matches = [];
  for (const line of lines) {
    for (const m of line.matchAll(re)) matches.push({ id: m[1], line });
  }
  // В карточке книги бывает много чужих профилей (комментарии, рекомендации).
  // Выбираем только профиль, рядом с которым видим имя нужного автора.
  const named = p ? matches.filter((m) => norm(m.line).includes(p)) : [];
  const ids = [...new Set(named.map((m) => m.id))];
  if (ids.length === 1) return ids[0];
  // Без имени нельзя угадывать ID среди нескольких ссылок.
  if (!p && matches.length === 1) return matches[0].id;
  return '';
}
export const knownLitnetAuthorId = (pen = '') =>
  norm(pen) === norm('Лана Фрейтаг') ? authorIdOf(LANA_LITNET_PROFILE, pen) : '';
// Дела в Планер: одно на «новые копии», по одному на «сайт не ответил»
export function piracyTodos(finds = [], today) {
  const live = finds.filter((f) => f.status !== 'gone' && f.status !== 'skip'), out = [];
  const fresh = live.filter((f) => !f.status || f.status === 'new');
  const doubt=groupEvidence(fresh.filter(f=>!claimAllowed(f)));
  if(doubt.length)out.push({id:'piracy-ask',date:today,text:`Пираты: проверить находки — ${doubt.length}`,sub:[...new Set(doubt.flat().map(f=>f.host))].slice(0,4).join(', ')});
  const ready=groupEvidence(fresh.filter(f=>claimAllowed(f)&&!historyReview(f)));
  if(ready.length)out.push({id:'piracy-new',date:today,text:`Пираты: ${ready.length} ${ready.length===1?'новая копия':ready.length<5?'новые копии':'новых копий'} — проверить перед отправкой`,sub:[...new Set(ready.flat().map(f=>f.host))].slice(0,4).join(', ')});
  for (const f of live) {
    const s = nextStep(f, today);
    if (s && !s.wait && (claimAllowed(f)||s.k==='confirm') && (s.k === 'host' || s.k === 'search' || s.k === 'confirm' || s.k === 'litnet')) out.push({ id: 'piracy-' + f.id + '-' + s.k, date: today, text: `Пираты, ${f.host}: ${s.text.charAt(0).toLowerCase() + s.text.slice(1)}`, sub: plainTitle(f.title || '') });
  }
  return out.slice(0, 6);
}
export function piracySummary(finds = []) {
  const n = (k) => finds.filter((f) => (f.status || 'new') === k).length;
  const logged = finds.filter(f => (f.status || 'new') === 'new' && historyReview(f)).length;
  return { fresh: n('new')-logged, work: n('sent') + n('host') + n('search') + logged, gone: n('gone'), all: finds.filter((f) => f.status !== 'skip').length };
}

// «Это не пират» не навсегда (12.11.2026, её правило: «даже если найдёт снова полный текст на той же странице — сообщать»):
// у спрятанной страницы запоминается объём текста (skipLen); при повторной проверке текста стало вдвое больше и хотя бы
// на 15 000 знаков (≈ несколько глав) — значит, выложили книгу, находка возвращается в «Новые».
export const SKIP_RECHECK_DAYS = 3;
export function fullTextBack(base, now) {
  base = +base || 0; now = +now || 0;
  return base > 0 && now >= base * 2 && now - base >= 15000;
}
// какие спрятанные страницы проверить сейчас: давно не проверяли (или ни разу), не больше n за раз
export function skipToRecheck(finds = [], nowMs = Date.now(), n = 6) {
  return finds.filter((f) => f.status === 'skip' && f.url && nowMs - (Date.parse(f.skipCheckAt || 0) || 0) >= SKIP_RECHECK_DAYS * 864e5)
    .sort((a, b) => (Date.parse(a.skipCheckAt || 0) || 0) - (Date.parse(b.skipCheckAt || 0) || 0)).slice(0, n);
}

