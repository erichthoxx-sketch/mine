// Ссылки для продвижения Литнета (utm_litref/ref): напоминания по сроку.
// Полностью чистая логика, даты в YYYY-MM-DD и UTC: результат не зависит от часового пояса.
// Правила Ланы: срок вт -> предыдущий чт; сб -> чт; вс -> пт; иначе предыдущий рабочий день.
import { addDays } from '../../js/calc.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const validDay = value => DATE.test(String(value || '')) &&
  !Number.isNaN(Date.parse(value + 'T00:00:00Z')) &&
  new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
export function promoReminderDate(expires) {
  if (!validDay(expires)) return '';
  const wd = weekday(expires);
  if (wd === 2) return addDays(expires, -5); // вторник: предыдущий четверг
  if (wd === 6 || wd === 0) return addDays(expires, -2); // суббота -> четверг, воскресенье -> пятница
  const prev = addDays(expires, -1);
  return weekday(prev) === 0 ? addDays(prev, -2) : weekday(prev) === 6 ? addDays(prev, -1) : prev;
}
export function isLitnetLink(value, type = 'promo') {
  if (!value) return type !== 'promo';
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && ['litnet.com', 'www.litnet.com'].includes(u.hostname) &&
      (type !== 'promo' || /^\/ref\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname));
  } catch { return false; }
}
// UTM-метка из «Мой Литнет» (в кабинете у ссылки своя метка: utm_litref=…; код может не совпадать с кодом в самой ссылке)
export function utmToken(s) {
  const v = String(s || '').trim(), m = /utm_litref=([A-Za-z0-9_-]{1,128})/.exec(v);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{6,128}$/.test(v) ? v : '';
}
// код ссылки для Метрики и Директа: вставленная UTM-метка главнее, иначе — код из самой ссылки
export const linkCode = (x) => utmToken(x?.utm) || promoToken(x?.url);
export function promoToken(link) {
  if (!isLitnetLink(link)) return '';
  return new URL(link).pathname.split('/').filter(Boolean)[1] || '';
}
// Три канала: Директ, соцсети или «Литнет платит» (таргетологи просят ссылку на профиль). Старые ссылки не переименовываем,
 // но распознаем явно названные Threads как соцсети.
export const PROMO_CHANNELS = [['direct','Директ'],['social','Соцсети'],['litnet','Литнет платит']];
// «Профиль автора» вместо книги: ссылка для продвижения на страницу автора (все книги)
export const PROFILE = 'profile', PROFILE_NAME = 'Профиль автора';
export function promoChannel(x = {}) {
  if (x.channel === 'social' || x.channel === 'direct' || x.channel === 'litnet') return x.channel;
  const source = String(x.campaign || x.socialPlatform || '').toLocaleLowerCase('ru');
  if (/литнет\s*плат/.test(source)) return 'litnet'; // старые ссылки «Альпийский - Литнет Платит»
  return /threads|тредс|инстаграм|instagram|вконтакте|\bvk\b|соцсет|tiktok|тик ?ток/.test(source) ? 'social' : 'direct';
}
export const promoChannelName = x => ({ social: 'Соцсети', litnet: 'Литнет платит' })[promoChannel(x)] || 'Директ';
export const promoSourceName = x => promoChannel(x) === 'social' ? String(x.socialPlatform || x.campaign || 'Соцсети').trim() : promoChannelName(x);
export const promoSection = x => promoChannel(x) === 'social' ? '/social' : '/marketing';
export const directPromoHref = x => promoChannel(x) === 'direct' && /^\d+$/.test(String(x.directCampaignId || '')) ? '../direct/#/c/' + x.directCampaignId : '';

// Campaign-linked records use two calendar days; other legacy channels retain their schedule.
export const promoRenewalDate = x => validDay(x?.expires) && promoChannel(x)==='direct' && x.directCampaignId ? addDays(x.expires,-2) : promoReminderDate(x?.expires);
export const promoDoneKey = (x) => 'utm-renew:' + x.id + ':' + x.expires + ':' + linkCode(x);
export function promoLinkTasks(links = [], today = '', { includeOverdue = true } = {}) {
  return links.filter(x => x && x.status !== 'archived' && validDay(x.expires) &&
      x.reminderDoneFor !== x.expires)
    .map(x => {
      const due = promoRenewalDate(x);
      return {
        id: x.id, bookId: x.bookId, expires: x.expires, due, doneKey: promoDoneKey(x),
        channel: promoChannel(x), source: promoSourceName(x),
        date: includeOverdue && today && due < today ? today : due,
        overdue: !!today && due < today,
        title: (promoChannel(x) === 'social' ? 'Соцсети' + (promoSourceName(x) !== 'Соцсети' ? ' · ' + promoSourceName(x) : '') : promoChannelName(x)) + ': обновить ссылку — «' + (x.bookId === PROFILE ? PROFILE_NAME : x.book || 'книга') + '»',
        sub: 'Мой Литнет · новые привязки до ' + x.expires + (x.campaign ? ' · ' + x.campaign : ''),
        to: directPromoHref(x) ? '' : promoSection(x), href: directPromoHref(x),
      };
    }).sort((a,b) => a.date.localeCompare(b.date) || a.expires.localeCompare(b.expires));
}
export function activePromoLinks(links = []) {
  return links.filter(x => x.status !== 'archived').slice().sort((a,b) => (a.expires || '').localeCompare(b.expires || ''));
}
