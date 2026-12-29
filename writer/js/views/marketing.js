import { spoilerList, spoilerHits } from '../../../js/spoilers.js';
import { piracyView } from './piracy.js';
import { contestCalendar } from './ccal.js';
import { esc, acts, changes, openSheet, closeSheet, opt, toast, uid, ask, download, copyRich } from '../../../js/ui.js';
import { fmtDate } from '../../../js/format.js';
import { resizeImage } from '../../../js/img.js';
import { ic } from '../../../js/icons.js';
import * as drive from '../drive.js';
import { STATUS } from './books.js';
import { widgetCard } from './widgets.js';
import { synText, synSource } from '../synopsis.js';
import { contests } from './plan.js';
import { svcInfo } from './pubfiles.js';
import { chaptersOf, docxBlob } from '../publish.js';
import { authorshipParas, sha256Hex } from '../authorship.js';
import { promoLinksPanel, promoLinksInline } from './promolinks.js';
import { PROFILE } from '../promolinks.js';
import { linksView } from './links.js';

const app = () => window.__app;
export const MTYPES = { banner: 'Баннер для постов', cover: 'Обложка', target: 'Креатив для таргета', manuscript: 'Рукопись', synopsis: 'Синопсис', 'review-shot': 'Отзывы (скриншот)', other: 'Другое' };
const isImg = (m) => !!m.thumb;

// Тексты для продвижения книги: всё, что нужно под рукой для постов, рекламы и конкурсов
const PROMO = { annotation: 'Аннотация', short: 'Короткий анонс для поста', tags: 'Теги и хэштеги', quotes: 'Цитаты для постов' };
const promoOf = (b) => b.promo || {};
const promoFilled = (b) => Object.keys(PROMO).filter((k) => (promoOf(b)[k] || '').trim()).length;
// Яндекс Директ: ограничения длины
const DIRECT = { h1: 56, h2: 30, text: 81 };
const directOf = (b) => b.direct || { ads: [] };
const mediaOf = (c, b, types) => c.data.w_media.filter((m) => m.bookId === b.id && types.includes(m.type)).sort((x, y) => (y.createdAt || '').localeCompare(x.createdAt || ''));

// ---------- список книг: по статусам, с поиском и готовностью материалов ----------
// Маркетинг — три вкладки тонкой линией: Книги · Конкурсы · Связи (Связи переехали сюда из меню, на их месте — «Сайт»)
const MK_TABS = [['books', 'Книги', '/marketing'], ['contests', 'Конкурсы', '/marketing/contests'], ['links', 'Связи', '/links'], ['piracy', 'Пираты', '/marketing/piracy'], ['pinterest', 'Pinterest', '/marketing/pinterest']];
export function marketingView(a, sub = 'books') {
  const tabs = `<div class="lg-tabs mk-tabs">${MK_TABS.map(([k, t, to]) => `<button class="${sub === k ? 'on' : ''}" data-act="go" data-to="${to}">${t}</button>`).join('')}</div>`;
  // Pinterest загружается только на своей вкладке: сбой модуля не влияет на остальные экраны.
  if (sub === 'pinterest') return {
    html: `<h2>Маркетинг</h2>${tabs}<div id="pinterest-panel" class="card"><p class="muted">Загрузка Pinterest…</p></div>`,
    after: () => {
      const root = document.getElementById('pinterest-panel');
      if (!root || root.dataset.loading) return;
      root.dataset.loading = '1';
      import('./pinterest.js').then(({ mountPinterest }) => {
        if (root.isConnected) mountPinterest(root, a);
      }).catch((error) => {
        console.error('Pinterest:', error);
        if (root.isConnected) root.textContent = 'Не удалось открыть Pinterest. Остальные разделы работают независимо.';
      });
    },
  };
  if (sub === 'piracy') return { html: `<h2>Маркетинг</h2>${tabs}${piracyView(a)}` };
  if (sub === 'links') return { html: `<h2>Маркетинг</h2>${tabs}${linksView(a, { embedded: true }).html}` };
  if (sub === 'contests') {
    const c = a.ctx();
    return { html: `<h2>Маркетинг</h2>${tabs}
  <div class="psec-h" style="margin-top:14px"><h2>Конкурсы</h2><button class="small-btn" data-act="contest.new">+ Конкурс</button></div>
  ${contests(c)}
  ${contestCalendar(c)}` };
  }
  const c = a.ctx(), st = a.ui.mSt || 'progress', q = (a.ui.mQ || '').toLowerCase();
  const by = (s) => c.wbooks.filter((b) => (b.status || 'progress') === s);
  const list = (st === 'all' ? c.wbooks : by(st)).filter((b) => !q || b.title.toLowerCase().includes(q));
  const chip = (k, label, n) => `<button class="chip${st === k ? ' on' : ''}" data-act="mk.st" data-v="${k}">${label}${n != null ? ` · ${n}` : ''}</button>`;
  const html = `<h2>Маркетинг</h2>${tabs}
  <div class="chips" style="margin-top:14px">${chip('progress', 'В процессе', by('progress').length)}${chip('done', 'Завершённые', by('done').length)}${chip('idea', 'Идеи', by('idea').length)}${chip('all', 'Все', c.wbooks.length)}</div>
  ${c.wbooks.length > 6 ? `<input type="search" value="${esc(a.ui.mQ || '')}" placeholder="Найти книгу" data-chg="mk.q" aria-label="Найти книгу" style="margin-bottom:10px">` : ''}
  ${list.length ? `<div class="mk-book-list">${list.map((b) => bookRow(c, b)).join('')}</div>` : `<div class="card"><p class="muted" style="margin:0">${c.wbooks.length ? 'В этой группе книг нет.' : 'Книг пока нет — добавьте их на вкладке «Книги».'}</p></div>`}
  <div style="margin-top:16px">${promoLinksPanel(c, { bookId: PROFILE, newChannels: [['litnet', '+ Для «Литнет платит»'], ['direct', '+ Для моего Директа']], title: 'Ссылки на профиль', hint: 'Нужны две разные ссылки, чтобы читательниц из «Литнет платит» и из вашего Директа было видно отдельно. Сделайте в кабинете Литнета ссылку для продвижения на свой профиль, нажмите нужную кнопку и вставьте её с датой окончания — Планер напомнит обновить.' })}</div>
  <h2 style="margin-top:20px">Рекламные инструменты</h2>
  <div class="card list mk-go">
    <a class="item" href="../direct/"><span class="mk-go-ic">${ic('ads')}</span><span class="mk-go-t"><b>Яндекс Директ</b><span class="sub">кампании, клики, покупки и что поправить</span></span>${ic('chevron')}</a>
    <a class="item" href="#" data-act="go" data-to="/social"><span class="mk-go-ic">${ic('links')}</span><span class="mk-go-t"><b>Соцсети</b><span class="sub">ссылки Threads и других площадок</span></span>${ic('chevron')}</a>
    <a class="item" href="../#/ads"><span class="mk-go-ic">${ic('ruble')}</span><span class="mk-go-t"><b>Реклама в «Доходах»</b><span class="sub">расходы и окупаемость: Литнет, Директ, Rocket</span></span>${ic('chevron')}</a>
  </div>
  <div style="margin-top:16px">${widgetCard(c)}</div>`;
  return { html };
}
function bookRow(c, b) {
  const t = mediaOf(c, b, ['target']).length, d = directOf(b).ads.length;
  // Нет UTM-ссылок — нет лишнего элемента в карточке.
  const utm = promoLinksInline(c, b.id);
  return `<div class="card mk-book-card">
    <a class="mk-row" href="#" data-act="go" data-to="/mk/${b.id}" aria-label="Открыть маркетинг книги ${esc(b.title)}">
      <span class="mk-cover">${b.cover ? `<img src="${b.cover}" alt="">` : `<span>${esc(b.title.slice(0, 1))}</span>`}</span>
      <span class="mk-info"><b>${esc(b.title)}</b><span class="sub">Тексты ${promoFilled(b)}/${Object.keys(PROMO).length} · Креативы ${t} · Объявления ${d}</span></span>
    </a>
    ${utm ? `<div class="mk-book-utm">${utm}</div>` : ''}
  </div>`;
}
// сводка готовности маркетинга — для страницы книги
export function mkSummary(c, b) {
  return {
    texts: promoFilled(b), textsAll: Object.keys(PROMO).length,
    banners: mediaOf(c, b, ['banner', 'cover']).length,
    creatives: mediaOf(c, b, ['target']).length, ads: directOf(b).ads.length,
    manuscript: !!b.fileId || mediaOf(c, b, ['manuscript']).length > 0,
    synopsis: svcInfo(b, 'synopsis').ok || mediaOf(c, b, ['synopsis']).length > 0,
    annotation: svcInfo(b, 'annotation').ok,
  };
}
acts['mk.go'] = (d) => { app().ui.mTab = d.tab || 'texts'; app().go('/mk/' + d.id); };
changes['mk.q'] = (v) => { app().ui.mQ = v.trim(); app().rerender(); };
acts['mk.st'] = (d) => { app().ui.mSt = d.v; };

// синопсис для чтения: строка-заголовок («Сеттинг», «Герои», «На что похож роман») — жирным, «Автор: …» — подпись жирным;
// длинный — первые строки и «Показать полностью» (раскрытие запоминается)
function synReadable(text) {
  const lines = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const head = (l, i) => i < lines.length - 1 && l.length <= 48 && !/[.!?,;:»"…)]$/.test(l) && !/^[—–-]/.test(l) && l.split(/\s+/).length <= 6;
  const row = (l, i) => { const m = /^([^:]{2,28}):\s+(.+)$/.exec(l);
    return m ? `<p><b>${esc(m[1])}:</b> ${esc(m[2])}</p>` : head(l, i) && !l.includes(':') ? `<p class="syn-h">${esc(l)}</p>` : `<p>${esc(l)}</p>`; };
  const html = lines.map(row);
  if (html.length <= 12) return `<div class="syn-read">${html.join('')}</div>`;
  return `<div class="syn-read">${html.slice(0, 10).join('')}<details class="fold-more" data-fold="syn-full"><summary><span class="fm-o">Показать полностью</span><span class="fm-c">Свернуть</span></summary>${html.slice(10).join('')}</details></div>`;
}

// ---------- страница книги: три блока ----------
export function bookMarketing(a, id) {
  const c = a.ctx(), b = c.wbooksById[id];
  if (!b) return { html: '<div class="card"><p>Книга не найдена.</p></div>' };
  const t = a.ui.mTab === 'target' ? 'target' : 'texts'; // «Для издательства» — только на странице книги (плитка «Издательство»)
  const tab = (k, label) => `<button class="chip${t === k ? ' on' : ''}" data-act="mk.tab" data-v="${k}">${label}</button>`;
  const body = t === 'target' ? targetBlock(c, b) : textsBlock(c, b);
  const html = `<p><a class="btn back" href="#" data-act="go" data-to="/marketing">← Маркетинг</a></p>
  <div class="row" style="gap:12px;margin-bottom:10px"><span class="mk-cover big">${b.cover ? `<img src="${b.cover}" alt="">` : `<span>${esc(b.title.slice(0, 1))}</span>`}</span>
    <div><h2 style="margin:0">${esc(b.title)}</h2><div class="small muted">${STATUS[b.status] || STATUS.progress}</div></div></div>
  <div class="chips">${tab('texts', 'Тексты и баннеры')}${tab('target', 'Для таргета')}</div>
  ${body}
  ${t === 'target' ? promoLinksPanel(c, { bookId: b.id, channel: 'direct' }) : ''}
  ${b.fileId ? `<div class="mk-auth"><button class="dl" data-act="mk.auth" data-id="${b.id}" title="Когда и как писалась книга: Документ, история версий, главы с отпечатками — в Word">${ic('download')}Справка об авторстве</button></div>` : ''}`;
  return { html };
}
acts['mk.tab'] = (d) => { app().ui.mTab = d.v; };
// справка об авторстве — Word: Документ, история версий по месяцам, главы с отпечатками SHA-256
acts['mk.auth'] = async (d) => {
  const b = app().ctx().wbooksById[d.id];
  try {
    await drive.ensureToken();
    toast('Собираю справку…');
    const [doc, meta, revs] = await Promise.all([drive.getDoc(b.fileId), drive.fileMeta(b.fileId), drive.revisionDates(b.fileId).catch(() => [])]);
    const chapters = [];
    for (const ch of chaptersOf(doc)) {
      const text = ch.paras.map((p) => (p.runs || []).map((r) => r.t).join('')).join('\n').trim();
      chapters.push({ title: ch.title, chars: ch.chars, hash: await sha256Hex(text) });
    }
    const s = app().ctx().settings;
    // даты и время — по часам владелицы, а не по Гринвичу
    const loc = (iso) => (iso ? new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60000).toISOString() : '');
    const paras = authorshipParas({ title: b.title, author: s.pseudonym || '', now: loc(new Date().toISOString()), revs: revs.map(loc), archive: s.archive?.lastRun ? { lastRun: loc(s.archive.lastRun) } : null, chapters,
      file: { name: meta?.name || b.title, created: loc(meta?.createdTime), modified: loc(meta?.modifiedTime), link: meta?.webViewLink || b.webViewLink || '' } });
    const blob = await docxBlob(await drive.loadJsZip(), paras, { title: b.title, author: s.pseudonym || '' });
    if (await download(`${latin(b.title)}_spravka_ob_avtorstve.docx`, blob, blob.type)) toast('Справка скачана');
  } catch (e) { toast('Не получилось собрать справку: ' + (e.message || e)); }
  return false;
};

const gallery = (items) => (items.length ? `<div class="gallery">${items.map((m) => `<button class="g-item" data-act="mk.open" data-id="${m.id}"><img src="${m.thumb}" alt="${esc(m.name || '')}"></button>`).join('')}</div>` : '');
const upBtn = (b, type, label, accept = 'image/*') => `<label class="btn">${label}<input type="file" accept="${accept}" multiple data-chg="mk.upload" data-book="${b.id}" data-type="${type}" hidden></label>`;
const driveNote = (c) => (drive.isConnected() && c.settings.wMarketingFolder ? '' : '<p class="small muted">Оригиналы файлов сохраняются на Google Диск (папка для маркетинга выбирается в настройках — шестерёнка вверху). Без Диска сохранится только уменьшенная копия картинок, а файлы рукописи и синопсиса загрузить нельзя.</p>');

// Тексты для постов + баннеры и обложки
function textsBlock(c, b) {
  const p = promoOf(b);
  return `<div class="card"><div class="row between"><h2 style="margin:0">Тексты для продвижения</h2><button data-act="mk.promo" data-id="${b.id}">Изменить</button></div>
    <div class="list">${Object.entries(PROMO).map(([k, label]) => { const v = (p[k] || '').trim();
      return `<div class="item"><div class="row between"><span class="small muted">${label}</span>${v ? `<button class="link" style="padding:0" data-act="copy" data-text="${esc(v)}">копировать</button>` : ''}</div>${v ? `<div class="idea-text">${esc(v)}</div>` : '<div class="small muted">не заполнено</div>'}</div>`; }).join('')}</div></div>
  <div class="card"><div class="row between"><h2 style="margin:0">Баннеры и обложки для постов</h2>${upBtn(b, 'banner', '+ Загрузить')}</div>
    ${gallery(mediaOf(c, b, ['banner', 'cover', 'other'])) || '<p class="small muted" style="margin:8px 0 0">Пока пусто.</p>'}</div>
  ${driveNote(c)}`;
}

const AD_DECISIONS = { keep: 'Оставить', pause: 'Приостановить', retest: 'Проверить заново' };
const AD_CHANGE = { creative: 'Креатив', discount: 'Скидка', campaign: 'Настройки кампании', other: 'Другое' };
function decisionJournal(c, b) {
  const camp = (c.data.campaigns || []).filter(x => c.incomeIdOf?.(b) && x.bookId === c.incomeIdOf(b));
  const names = new Map(camp.map(x => [String(x.id),x.name]));
  const rows = (Array.isArray(b.adDecisions) ? b.adDecisions : []).slice(0, 10);
  return `<div class="card"><div class="row between"><h2 style="margin:0">Решения по рекламе</h2><button class="small-btn" data-act="mk.decision" data-id="${esc(b.id)}">+ Решение</button></div>
    <p class="small muted">Запись для себя: не меняет кампанию и не тратит деньги.</p>${rows.length ? `<div class="list">${rows.map(x => `<div class="item"><b>${esc(AD_DECISIONS[x.action] || 'Решение')}</b> · <span class="small">${esc(fmtDate(x.date))}</span><div class="small">${esc((names.get(x.campaignId) || x.campaignName || 'По книге в целом') + ' · ' + (AD_CHANGE[x.change] || 'Другое'))}</div><div style="overflow-wrap:anywhere">${esc(x.reason)}</div></div>`).join('')}</div>` : '<p class="small muted">Пока записей нет.</p>'}</div>`;
}
acts['mk.decision'] = ({id}) => {
  const a = app(), c = a.ctx(), b = c.wbooksById[id];
  if (!b) return false;
  const camp = (c.data.campaigns || []).filter(x => c.incomeIdOf?.(b) && x.bookId === c.incomeIdOf(b));
  const choices = opts => Object.entries(opts).map(([v,n]) => `<option value="${v}">${n}</option>`).join('');
  openSheet('Решение по рекламе', `<label>Когда</label><input type="date" required name="date" value="${esc(c.today)}">
    <label>Кампания</label><select name="campaign"><option value="">По книге в целом</option>${camp.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>
    <label>Решение</label><select name="decision">${choices(AD_DECISIONS)}</select>
    <label>Что проверяли или меняли</label><select name="change">${choices(AD_CHANGE)}</select>
    <label>Почему</label><textarea name="reason" maxlength="700" rows="3" required></textarea>`, async fd => {
    const current = a.ctx().wbooksById[id];
    const date=String(fd.get('date')||''), action=String(fd.get('decision')||''), change=String(fd.get('change')||''), reason=String(fd.get('reason')||'').trim();
    if (!current || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Object.hasOwn(AD_DECISIONS,action) || !Object.hasOwn(AD_CHANGE,change) || !reason || reason.length>700) return false;
    const campaign = camp.find(x => String(x.id) === fd.get('campaign'));
    const record = { date, action, change, reason, campaignId: String(campaign?.id || ''), campaignName: String(campaign?.name || '') };
    try { await a.store.patch('w_books', id, { adDecisions: [record, ...(Array.isArray(current.adDecisions) ? current.adDecisions : [])].slice(0, 50) }); }
    catch (e) { toast(e.message || 'Решение не сохранилось'); return false; }
    toast('Решение записано');
  }, {submitText:'Записать решение'});
  return false;
};

// Для таргета: креативы и тексты объявлений для Яндекс Директа, пакет для таргетолога одной кнопкой
function targetBlock(c, b) {
  const dr = directOf(b), cr = mediaOf(c, b, ['target']);
  const len = (s, max) => `<span class="${(s || '').length > max ? 'down' : 'muted'}">${(s || '').length}/${max}</span>`;
  return `${decisionJournal(c,b)}<div class="card"><div class="row between"><h2 style="margin:0">Креативы</h2>${upBtn(b, 'target', '+ Загрузить')}</div>
    ${gallery(cr) || '<p class="small muted" style="margin:8px 0 0">Загрузите баннеры для рекламы — квадрат 1:1, горизонтальный 16:9 и вертикальный 9:16 подходят для Яндекс Директа.</p>'}</div>
  <div class="card"><div class="row between"><h2 style="margin:0">Объявления для Яндекс Директа</h2><button data-act="mk.ad" data-id="${b.id}">+ Объявление</button></div>
    ${dr.ads.length ? `<div class="list">${dr.ads.map((x, i) => `<div class="item"><div class="row between"><b>${esc(x.h1 || 'Без заголовка')}</b><button class="link" style="padding:0" data-act="mk.ad" data-id="${b.id}" data-i="${i}">изменить</button></div>
      ${x.h2 ? `<div>${esc(x.h2)}</div>` : ''}<div class="small">${esc(x.text || '')}</div>
      <div class="small">Заголовок ${len(x.h1, DIRECT.h1)} · доп. заголовок ${len(x.h2, DIRECT.h2)} · текст ${len(x.text, DIRECT.text)}</div>
      ${spoilerHits([x.h1, x.h2, x.text].join(' '), spoilerList(b)).map((h) => `<div class="small down">Раскрывает: «${esc(h)}»</div>`).join('')}</div>`).join('')}</div>` : '<p class="small muted" style="margin:8px 0 0">Добавьте 2–4 варианта: таргетолог запустит их и оставит лучший.</p>'}
    <h3>Для таргетолога</h3>
    <div class="kv"><div><span>Ссылка на книгу</span><b>${dr.link ? esc(dr.link) : '—'}</b></div><div><span>Аудитория</span><b>${dr.audience ? esc(dr.audience) : '—'}</b></div></div>
    ${spoilerList(b).length ? `<p class="small" style="margin:0 0 8px">Не раскрывать в рекламе: ${spoilerList(b).map((x) => `«${esc(x)}»`).join(', ')}</p>` : '<p class="small muted" style="margin:0 0 8px">Повороты, которые нельзя выдавать в рекламе, можно записать в «Ссылка, аудитория, пожелания» — приложение будет предупреждать.</p>'}
    ${dr.notes ? `<p class="small" style="margin:0 0 8px">${esc(dr.notes)}</p>` : ''}
    <div class="row"><button data-act="mk.brief" data-id="${b.id}">Ссылка, аудитория, пожелания</button></div></div>
  <div class="card"><h2>Отправить таргетологу</h2>
    <p class="small muted" style="margin-top:0">Один архив: креативы (оригиналы с Диска) и файл с текстами объявлений, ссылкой и пожеланиями — удобно переслать и скопировать.</p>
    <div class="row"><button class="primary" data-act="mk.targetZip" data-id="${b.id}">Скачать пакет для таргетолога</button><button data-act="mk.targetCopy" data-id="${b.id}">Скопировать тексты</button>${b.mkFolders?.target ? `<a class="btn" href="${esc(b.mkFolders.target.link)}" target="_blank" rel="noopener">${ic('folder')} Папка на Диске</a>` : ''}</div></div>
  ${driveNote(c)}`;
}

// Для издательства: рукопись, синопсис, аннотация — и всё одним архивом
// для плитки «Издательство» на странице книги: свои файлы рукописи и синопсиса (кнопка пакета там уже есть сверху)
export const pubFiles = (c, b) => pubBlock(c, b).split('<div class="card"><h2>Отправить в издательство</h2>')[0];
export function pubBlock(c, b) {
  const man = mediaOf(c, b, ['manuscript']), syn = mediaOf(c, b, ['synopsis']);
  const fileRow = (m) => `<div class="item row between"><span>${ic('doc')} ${esc(m.name)}<span class="sub">${fmtDate((m.createdAt || '').slice(0, 10))}</span></span><span class="row">${m.webViewLink ? `<a class="btn" href="${esc(m.webViewLink)}" target="_blank" rel="noopener">Открыть</a>` : ''}<button class="link danger" data-act="mk.del" data-id="${m.id}">убрать</button></span></div>`;
  const ok = drive.isConnected() && c.settings.wMarketingFolder;
  return `<div class="card"><h2>Рукопись</h2>
    ${b.fileId ? `<div class="item row between"><span>${ic('doc')} Текст книги из Google Документа<span class="sub">в пакет — в формате Word, всегда свежая версия</span></span>${b.webViewLink ? `<a class="btn" href="${esc(b.webViewLink)}" target="_blank" rel="noopener">Открыть</a>` : ''}</div>` : ''}
    <div class="list">${man.map(fileRow).join('')}</div>
    <div class="row" style="margin-top:8px">${ok ? upBtn(b, 'manuscript', '+ Загрузить файл рукописи', '.doc,.docx,.pdf,.rtf,.odt,.txt') : ''}</div></div>
  <div class="card"><div class="row between"><h2 style="margin:0">Синопсис</h2><button data-act="syn.edit" data-id="${b.id}" data-back="/book/${b.id}">${synText(b) ? 'Изменить' : 'Написать'}</button></div>
    ${synText(b) ? `<div class="small muted" style="margin:4px 0 6px">${esc(synSource(b))}</div>${synReadable(synText(b))}` : '<p class="small muted" style="margin:6px 0 0">Можно написать здесь или загрузить готовый файл.</p>'}
    <div class="list">${syn.map(fileRow).join('')}</div>
    <div class="row" style="margin-top:8px">${ok ? upBtn(b, 'synopsis', '+ Загрузить файл синопсиса', '.doc,.docx,.pdf,.rtf,.odt,.txt') : ''}</div></div>
  <div class="card"><h2>Отправить в издательство</h2>
    <p class="small muted" style="margin-top:0">Архив: рукопись одним файлом Word в оформлении для издательства и синопсис из вкладки «Синопсис».</p>
    <div class="row"><button class="primary" data-act="mk.pubZip" data-id="${b.id}">Скачать пакет для издательства</button>${b.mkFolders?.pub ? `<a class="btn" href="${esc(b.mkFolders.pub.link)}" target="_blank" rel="noopener">${ic('folder')} Папка на Диске</a>` : ''}</div></div>
  ${driveNote(c)}`;
}

// ---------- сохранение файлов: уменьшенная копия картинки — в базу, оригинал — в папку книги на Диске ----------
const FOLDER = { target: 'Таргет', manuscript: 'Издательство', synopsis: 'Издательство', banner: 'Посты', cover: 'Посты', 'review-shot': 'Отзывы', other: 'Посты' };
async function bookFolder(b, type) {
  const c = app().ctx(), root = c.settings.wMarketingFolder;
  if (!root || !drive.hasFreshToken()) return null;
  const bf = await drive.ensureFolder(b.title, root);
  const sub = await drive.ensureFolder(FOLDER[type] || 'Посты', bf.id);
  const key = type === 'review-shot' ? 'reviews' : type === 'target' ? 'target' : type === 'manuscript' || type === 'synopsis' ? 'pub' : 'posts';
  if (!b.mkFolders?.[key]) await app().store.patch('w_books', b.id, { mkFolders: { ...(app().ctx().wbooksById[b.id]?.mkFolders || {}), [key]: { id: sub.id, link: sub.webViewLink } } });
  return sub.id;
}
export async function saveMedia(file, { type = 'banner', bookId = '', thumb, requireOriginal = false } = {}) {
  const c = app().ctx(), b = bookId ? c.wbooksById[bookId] : null;
  const image = /^image\//.test(file.type);
  const item = { id: 'm' + uid(), name: file.name, type, bookId, mime: file.type, thumb: image ? (thumb || await resizeImage(file, 600)) : '', createdAt: new Date().toISOString() };
  if (requireOriginal && (!drive.hasFreshToken() || !c.settings.wMarketingFolder)) throw new Error('Нужен подключенный Google Диск и папка маркетинга');
  if (drive.hasFreshToken() && c.settings.wMarketingFolder) {
    try {
      const folder = b ? await bookFolder(b, type) : c.settings.wMarketingFolder;
      const f = await drive.uploadFile(file, file.name, folder); item.driveId = f.id; item.webViewLink = f.webViewLink;
    } catch (e) { if (requireOriginal) throw e; toast('На Диск не загрузилось: ' + e.message); }
  }
  if (requireOriginal && !item.driveId) throw new Error('Оригинал не загрузился на Google Диск');
  if (!image && !item.driveId) { toast('Файлы рукописи и синопсиса сохраняются только на Google Диск — подключите его.'); return null; }
  await app().store.put('w_media', item);
  return item;
}
// дозагрузить оригинал в полном качестве для картинки, у которой есть только уменьшенная копия
changes['mk.orig'] = async (v, el) => {
  const file = el.files?.[0]; if (!file) return;
  const c = app().ctx(), m = c.data.w_media.find((x) => x.id === el.dataset.id);
  if (!m) return;
  try { await drive.ensureToken(); } catch (e) { toast('Подключите Google Диск: ' + e.message); return; }
  if (!c.settings.wMarketingFolder) { toast('Выберите папку для баннеров в Настройках'); return; }
  try {
    const b = m.bookId ? c.wbooksById[m.bookId] : null;
    const folder = b ? await bookFolder(b, m.type) : c.settings.wMarketingFolder;
    const f = await drive.uploadFile(file, file.name, folder);
    await app().store.put('w_media', { ...m, driveId: f.id, webViewLink: f.webViewLink, name: file.name, mime: file.type });
    closeSheet(); toast('Оригинал сохранён на Google Диске');
  } catch (e) { toast('На Диск не загрузилось: ' + e.message); }
};
changes['mk.upload'] = async (v, el) => {
  const files = [...el.files]; el.value = '';
  if (!files.length) return;
  try { await drive.ensureToken(); } catch { /* без Диска — только копии картинок */ }
  toast('Загружаю…');
  let n = 0;
  for (const f of files) { try { if (await saveMedia(f, { bookId: el.dataset.book || '', type: el.dataset.type || 'banner' })) n++; } catch (e) { toast(e.message); } }
  if (n) toast(`Загружено: ${n}`);
};
acts['mk.open'] = (d) => {
  const c = app().ctx(), m = c.data.w_media.find((x) => x.id === d.id);
  openSheet(m.name || 'Картинка', `<img src="${m.thumb}" alt="" style="width:100%;border-radius:16px">
    ${m.webViewLink ? `<p><a class="btn" href="${esc(m.webViewLink)}" target="_blank" rel="noopener">Открыть оригинал на Google Диске</a></p>` : `<div class="mk-orig"><p class="small muted" style="margin:0">Здесь только уменьшенная копия: когда картинку добавляли, Google Диск не был подключён, и оригинал в полном качестве никуда не сохранился.</p>
      <label class="btn">${ic('download')} Загрузить оригинал на Диск<input type="file" accept="image/*" data-chg="mk.orig" data-id="${m.id}" hidden></label></div>`}
    <div class="f2"><div><label for="mt">Где использовать</label><select id="mt" name="type">${Object.entries(MTYPES).filter(([k]) => !['manuscript', 'synopsis'].includes(k)).map(([k, v]) => opt(k, v, m.type)).join('')}</select></div>
    <div><label for="mb">Книга</label><select id="mb" name="bookId"><option value="">—</option>${c.wbooks.map((b) => opt(b.id, b.title, m.bookId)).join('')}</select></div></div>
    <p><button type="button" class="link danger" data-act="mk.del" data-id="${m.id}">Убрать</button></p>`, async (fd) => {
    await app().store.put('w_media', { ...m, type: fd.get('type'), bookId: fd.get('bookId') || '' });
  });
};
acts['mk.del'] = async (d) => {
  if (!(await ask('Убрать из приложения? Файл на Google Диске останется.', 'Убрать'))) return;
  await app().store.remove('w_media', d.id);
  document.getElementById('sheet').close();
};

// ---------- формы ----------
acts['mk.promo'] = (d) => {
  const b = app().ctx().wbooksById[d.id], p = promoOf(b);
  openSheet(`Тексты — ${b.title}`, Object.entries(PROMO).map(([k, label]) => `<label for="pr_${k}">${label}</label><textarea id="pr_${k}" name="${k}" style="min-height:${k === 'annotation' || k === 'quotes' ? 140 : 80}px">${esc(p[k] || '')}</textarea>`).join('') + '<div class="hint">Цитаты — каждая с новой строки.</div>', async (fd) => {
    await app().store.patch('w_books', b.id, { promo: Object.fromEntries(Object.keys(PROMO).map((k) => [k, (fd.get(k) || '').trim()])) });
    toast('Тексты сохранены');
  });
};
acts['mk.ad'] = (d) => {
  const b = app().ctx().wbooksById[d.id], dr = directOf(b), i = d.i != null ? Number(d.i) : null, x = i != null ? dr.ads[i] : {};
  openSheet(i != null ? 'Объявление' : 'Новое объявление', `
    <label for="a1">Заголовок (до ${DIRECT.h1} знаков)</label><input id="a1" name="h1" maxlength="${DIRECT.h1}" value="${esc(x.h1 || '')}" required>
    <label for="a2">Дополнительный заголовок (до ${DIRECT.h2})</label><input id="a2" name="h2" maxlength="${DIRECT.h2}" value="${esc(x.h2 || '')}">
    <label for="a3">Текст (до ${DIRECT.text} знаков)</label><textarea id="a3" name="text" maxlength="${DIRECT.text}" style="min-height:80px">${esc(x.text || '')}</textarea>
    <div class="hint">Лимиты Яндекс Директа: заголовок 56, доп. заголовок 30, текст 81 знак.</div>
    ${i != null ? `<p><button type="button" class="link danger" data-act="mk.adDel" data-id="${b.id}" data-i="${i}">Удалить объявление</button></p>` : ''}`, async (fd) => {
    const ad = { h1: (fd.get('h1') || '').trim(), h2: (fd.get('h2') || '').trim(), text: (fd.get('text') || '').trim() };
    const ads = [...dr.ads]; if (i != null) ads[i] = ad; else ads.push(ad);
    await app().store.patch('w_books', b.id, { direct: { ...dr, ads } });
    const hit = spoilerHits([ad.h1, ad.h2, ad.text].join(' '), spoilerList(b));
    if (hit.length) toast(`Осторожно: объявление раскрывает «${hit.join('», «')}»`);
  });
};
acts['mk.adDel'] = async (d) => {
  const b = app().ctx().wbooksById[d.id], dr = directOf(b);
  await app().store.patch('w_books', b.id, { direct: { ...dr, ads: dr.ads.filter((_, k) => k !== Number(d.i)) } });
  document.getElementById('sheet').close();
};
acts['mk.brief'] = (d) => {
  const b = app().ctx().wbooksById[d.id], dr = directOf(b);
  openSheet('Для таргетолога', `<label for="bl">Ссылка на книгу на Литнете</label><input id="bl" name="link" value="${esc(dr.link || '')}" placeholder="https://litnet.com/ru/book/…">
    <label for="ba">Аудитория и интересы</label><textarea id="ba" name="audience" placeholder="женщины 25–55, любовные романы, бытовое фэнтези…">${esc(dr.audience || '')}</textarea>
    <label for="bn">Пожелания</label><textarea id="bn" name="notes" placeholder="бюджет, сроки, что уже пробовали">${esc(dr.notes || '')}</textarea>
    <label for="bs">Не раскрывать в рекламе</label><textarea id="bs" name="spoilers" placeholder="каждый поворот с новой строки, например: муж жив">${esc(dr.spoilers || '')}</textarea>
    <div class="hint">Приложение предупредит, если объявление здесь, в Директе или на сайте выдаёт это. Таргетолог тоже получит этот список в пакете.</div>`, async (fd) => {
    await app().store.patch('w_books', b.id, { direct: { ...dr, link: (fd.get('link') || '').trim(), audience: (fd.get('audience') || '').trim(), notes: (fd.get('notes') || '').trim(), spoilers: (fd.get('spoilers') || '').trim() } });
  });
};
acts['mk.synopsis'] = (d) => acts['syn.edit']({ id: d.id, back: '/mk/' + d.id });

// ---------- пакеты одной кнопкой ----------
function targetText(c, b) {
  const dr = directOf(b), p = promoOf(b);
  const lines = [...[`Книга: «${b.title}»`, dr.link ? `Ссылка: ${dr.link}` : null, dr.audience ? `Аудитория: ${dr.audience}` : null, dr.notes ? `Пожелания: ${dr.notes}` : null, spoilerList(b).length ? `Не раскрывать в рекламе (сюжетные повороты): ${spoilerList(b).join('; ')}` : null].filter(Boolean), ''];
  dr.ads.forEach((x, i) => lines.push(...[`Объявление ${i + 1}`, `Заголовок: ${x.h1}`, x.h2 ? `Доп. заголовок: ${x.h2}` : null, `Текст: ${x.text}`].filter(Boolean), ''));
  if (p.annotation) lines.push('Аннотация:', p.annotation, '');
  return lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim();
}
// имя архива латиницей — так браузеры точно сохранят его с правильным названием
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const latin = (s) => String(s || '').toLowerCase().split('').map((ch) => (TR[ch] ?? ch)).join('').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'kniga';
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80);
async function blobOf(m) {
  if (m.driveId && drive.hasFreshToken()) { try { return await drive.fileBlob({ id: m.driveId, mimeType: m.mime || '', name: m.name }); } catch { /* возьмём копию */ } }
  return m.thumb ? (await fetch(m.thumb)).blob() : null;
}
async function zipDownload(name, files) {
  const Zip = await drive.loadJsZip(), z = new Zip();
  const yo = (t) => t.replace(/ё/g, 'е').replace(/Ё/g, 'Е'); // в файлах — без «ё»
  for (const [path, data] of files) if (data) z.file(yo(path), typeof data === 'string' ? yo(data) : data);
  const blob = await z.generateAsync({ type: 'blob' });
  if (await download(name, blob, 'application/zip')) toast('Архив скачан');
}
acts['mk.targetCopy'] = async (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id];
  toast((await copyRich(targetText(c, b)).catch(() => false)) ? 'Тексты скопированы — вставьте в сообщение таргетологу' : 'Не получилось скопировать');
};
acts['mk.targetZip'] = async (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id];
  try { await drive.ensureToken(); } catch { /* без Диска — копии картинок */ }
  toast('Собираю архив…');
  const files = [[`Тексты — ${safe(b.title)}.txt`, targetText(c, b)]];
  for (const m of mediaOf(c, b, ['target'])) files.push([`Креативы/${safe(m.name) || m.id + '.jpg'}`, await blobOf(m)]);
  await zipDownload(`target-${latin(b.title)}.zip`, files);
};

acts.copy ||= async (d) => {
  toast((await copyRich(d.text).catch(() => false)) ? 'Скопировано' : 'Не получилось скопировать — выделите текст вручную');
};
