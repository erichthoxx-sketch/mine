// UTM/реферальные ссылки Литнета: единый реестр в Маркетинге + карточках книг.
import { esc, acts, toast, openSheet, ask, opt, uid } from '../../../js/ui.js';
import { fmtDate } from '../../../js/format.js';
import { activePromoLinks, isLitnetLink, promoReminderDate, promoRenewalDate, linkCode, utmToken, promoChannel, promoChannelName, PROMO_CHANNELS, PROFILE, PROFILE_NAME } from '../promolinks.js';

const app = () => window.__app;
const linkList = (c, bookId = '', channel = '') => activePromoLinks(c.data.w_promolinks || []).filter(x => (!bookId || x.bookId === bookId) && (!channel || promoChannel(x) === channel));
const human = value => value ? fmtDate(value) : 'Не указана';
const bookTitle = (c, x) => x.bookId === PROFILE ? PROFILE_NAME : c.wbooksById[x.bookId]?.title || 'Книга не найдена';
const safeLink = url => isLitnetLink(url) ? url : '';
const displayLink = url => {
  const u = safeLink(url);
  return u ? `<a href="${esc(u)}" rel="noopener noreferrer" target="_blank" class="utm-url">${esc(u)}</a>` : '<span class="muted">нет ссылки</span>';
};
const status = (x, today) => !x.expires ? 'Указать срок' : x.expires < today ? 'Новые привязки завершены' : x.expires === today ? 'Последний день новых привязок' : 'Привязки до ' + human(x.expires);
// На списке книг — только компактная кнопка и статус, а не целый пустой UTM-блок.
// Полная карточка ссылок показывается после открытия книги → «Для таргета».
export function promoLinksInline(c, bookId) {
  const items = linkList(c, bookId, 'direct');
  if (!items.length) return ''; // Никакой пустой секции и даже кнопки: ссылка добавляется внутри книги.
  const nearest = items[0];
  const expired = !!nearest.expires && nearest.expires < c.today;
  return `<button type="button" class="mk-utm-action mk-utm-ready${expired ? ' is-expired' : ''}" data-act="mk.go" data-id="${esc(bookId)}" data-tab="target" title="${esc(nearest.campaign || 'Открыть UTM-ссылки')}">
    UTM · ${items.length} <span>${nearest.expires ? (expired ? 'истекла ' : 'до ') + human(nearest.expires) : 'указать срок'}</span>
  </button>`;
}
export function promoLinksPanel(c, { bookId = '', compact = false, channel = '', title = '', hint = '', newChannel = '', newChannels = null } = {}) {
  const items = linkList(c, bookId, channel);
  // несколько кнопок «+»: например, у профиля — отдельная ссылка для «Литнет платит» и для своего Директа
  const btn = (ch, label) => `<button class="small-btn" data-act="utm.new"${bookId ? ` data-book="${esc(bookId)}"` : ''}${ch ? ` data-channel="${ch}"` : ''}>${label}</button>`;
  const btns = newChannels ? newChannels.map(([ch, label]) => btn(ch, label)).join('') : btn(channel || newChannel, '+ Ссылка');
  return `<div class="${compact ? 'utm-panel utm-panel-compact' : 'card utm-panel'}">
    <div class="row between"><h2 style="margin:0">${title || (channel==='social'?'Ссылки соцсетей':channel==='direct'?'Ссылки Директа':channel==='litnet'?'Ссылки «Литнет платит»':'UTM-ссылки')}</h2><div class="row">${btns}</div></div>
    ${hint ? `<p class="small muted" style="margin:4px 0 8px">${hint}</p>` : ''}
    ${!items.length ? '<p class="small muted">Ссылок пока нет.</p>' : `
      <div class="utm-list">${items.map(x=>`<div class="utm-item">
        <div class="row between">
          <div class="utm-main"><b>${esc(x.campaign || 'Источник')}</b>
            ${!channel ? `<span class="small muted">${promoChannelName(x)}</span>` : ''}
            ${!bookId ? `<span class="small muted">${esc(bookTitle(c,x))}</span>` : ''}
          </div>
          <button class="link" data-act="utm.edit" data-id="${esc(x.id)}">Изменить</button>
        </div>
        <div class="utm-urlrow">${displayLink(x.url)}</div>
        <div class="small muted utm-token">utm_litref=${esc(linkCode(x))} <button class="link" data-act="utm.copy" data-v="utm_litref=${esc(linkCode(x))}">Скопировать для Директа</button></div>
        ${x.destination ? `<div class="small muted">${displayLink(x.destination)}</div>` : ''}
        <div class="utm-meta">
          <span class="${x.expires && x.expires < c.today ? 'down' : 'muted'}">${esc(status(x,c.today))}</span>
          <span>Напомнить: <b>${human(promoRenewalDate(x))}</b></span>
          ${Number.isFinite(Number(x.readers)) && x.readers !== '' ? `<span>Новых читателей: ${esc(String(x.readers))}</span>` : ''}
        </div>
      </div>`).join('')}</div>
    `}
  </div>`;
}
const fields = (c, x={}, locked='', presetChannel='') => `
  <label>Книга</label>
  <select name="bookId" required>
    <option value="">Выбрать книгу</option>
    ${opt(PROFILE, PROFILE_NAME + ' (все книги)', locked||x.bookId||'')}
    ${c.wbooks.map(b=>opt(b.id,b.title,locked||x.bookId||'')).join('')}
  </select>
  <label>Канал</label>
  <select name="channel">${PROMO_CHANNELS.map(([k, t]) => opt(k, t, presetChannel || promoChannel(x))).join('')}</select>
  <label>Кампания / площадка</label>
  <input name="campaign" value="${esc(x.campaign||'')}" maxlength="180" placeholder="Threads · шапка профиля / реклама таргетолога" required>
  <label>Ссылка для продвижения из Литнета</label>
  <input name="url" type="url" value="${esc(x.url||'')}" placeholder="https://litnet.com/ref/...">
  <label>UTM-метка из «Мой Литнет» (если отличается от кода ссылки)</label>
  <input name="utm" value="${esc(x.utm||'')}" placeholder="utm_litref=...">
  <label>Куда ведёт: книга или профиль (необязательно)</label>
  <input name="destination" type="url" value="${esc(x.destination||'')}" placeholder="https://litnet.com/ru/book/...">
  <div class="f2">
    <div><label>Новые привязки до</label><input name="expires" type="date" value="${esc(x.expires||'')}" required></div>
    <div><label>Новых читателей (необязательно)</label><input name="readers" inputmode="numeric" value="${esc(String(x.readers??''))}" placeholder="Например, 96"></div>
  </div>
`;
function entry(fd, previous = {}) {
  const bookId=String(fd.get('bookId')||''), campaign=String(fd.get('campaign')||'').trim(),
    url=String(fd.get('url')||'').trim(), destination=String(fd.get('destination')||'').trim(),
    expires=String(fd.get('expires')||''), rawReaders=String(fd.get('readers')||'').trim();
  if(bookId!==PROFILE && !app().ctx().wbooksById[bookId]) throw new Error('Выберите книгу или «Профиль автора»');
  if(!campaign) throw new Error('Впиши название кампании');
  if(url&&!isLitnetLink(url)||!url&&!(String(fd.get('channel')||promoChannel(previous))==='direct'&&utmToken(fd.get('utm')))) throw new Error('Нужна действительная ссылка Литнета или метка Директа');
  if(destination && !isLitnetLink(destination,'destination')) throw new Error('Ссылка на книгу должна вести на https://litnet.com/');
  if(!promoReminderDate(expires)) throw new Error('Укажите действительную дату окончания ссылки');
  if(rawReaders && (!/^\d+$/.test(rawReaders) || Number(rawReaders)>100000000)) throw new Error('Число новых читателей должно быть неотрицательным');
  const rawTag=String(fd.get('utm')||'').trim(), token=utmToken(rawTag), utm=token?'utm_litref='+token:'';
  if(rawTag&&!token) throw new Error('Проверьте метку utm_litref');
  const changed = previous.url !== url || previous.expires !== expires || utmToken(previous.utm) !== token;
  const history = [...(previous.history||[])];
  if ((previous.url || previous.utm) && changed) history.push({ url: previous.url, utm: previous.utm||'', expires: previous.expires, savedAt: new Date().toISOString() });
  const channel=String(fd.get('channel')||promoChannel(previous));
  if(!PROMO_CHANNELS.some(([k])=>k===channel)) throw new Error('Выберите канал');
  return { ...previous, bookId,book:bookId===PROFILE?PROFILE_NAME:(app().ctx().wbooksById[bookId]?.title||previous.book||''),campaign,channel,url,utm,destination,expires,readers:rawReaders===''?'':Number(rawReaders),
    ...(channel!=='direct'?{directCampaignId:'',appliedTag:'',appliedAt:''}:changed?{appliedTag:'',appliedAt:''}:{}),
    history:history.slice(-20), ...(changed ? {reminderDoneFor:''} : {}),
    status:'active', modifiedAt:new Date().toISOString() };
}
// Явная метка Литнета важнее кода реферальной ссылки.
acts['utm.copy'] = async (d) => { try { await navigator.clipboard.writeText(d.v); toast('Скопировано — вставьте в Директе: кампания → «Параметры URL»'); } catch { prompt('Скопируйте метку:', d.v); } return false; };
acts['utm.new'] = d => {
  const c=app().ctx();
  openSheet('Новая персональная ссылка',fields(c,{},d.book||'',d.channel||''),async fd=>{
    try { const v=entry(fd); await app().store.put('w_promolinks',{id:'utm_'+uid(),createdAt:new Date().toISOString(),...v});
      toast('Ссылка сохранена. Задача появится в Планере.'); }
    catch(e){toast(e.message);return false;}
  },{submitText:'Сохранить ссылку'});
};
acts['utm.edit'] = d => {
  const c=app().ctx(), x=(c.data.w_promolinks||[]).find(v=>v.id===d.id);
  if(!x)return false;
  openSheet('UTM-ссылка · '+(x.campaign||''),fields(c,x)+`
    <div class="row" style="margin-top:18px"><button type="button" data-act="utm.archive" data-id="${esc(x.id)}" class="link danger">Перенести в архив</button></div>
    ${x.history?.length ? `<details><summary>История обновлений (${x.history.length})</summary>
      ${x.history.slice().reverse().map(h=>`<div class="small muted">До ${human(h.expires)} · ${displayLink(h.url)}</div>`).join('')}
    </details>` : ''}`,
    async fd=>{
      try {const v=entry(fd,x);await app().store.put('w_promolinks',v);toast('Ссылка и напоминание обновлены');}
      catch(e){toast(e.message);return false;}
    },{submitText:'Сохранить изменения'});
};
acts['utm.archive'] = async d =>{
  const c=app().ctx(),x=(c.data.w_promolinks||[]).find(v=>v.id===d.id);
  if(!x||!(await ask('Перенести ссылку в архив? Напоминания по ней исчезнут, но историю сохраним.','В архив')))return false;
  await app().store.put('w_promolinks',{...x,status:'archived',archivedAt:new Date().toISOString()});
  document.getElementById('sheet')?.close();toast('Ссылка в архиве');return false;
};
