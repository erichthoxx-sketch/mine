// Маркетинг → «Пираты»: найденные копии книг и путь по каждой — письмо сайту → письмо хостингу → убрать из поиска.
// Поиск идёт сам раз в сутки (piracyscan.js); расчёты и тексты писем — piracy.js.
import { ic } from '../../../js/icons.js';
import { esc, acts, changes, toast, openSheet, fold, copyRich, ask } from '../../../js/ui.js';
import { fmtDate, plural } from '../../../js/format.js';
import { searchQueries, ENGINES, LEGIT, PIRATE_HINT, PIRATE_WORDS, nextStep, letterSite, letterHost, letterFormal, mailto, SEARCH_FORMS, CF_FORM, findId, hostOf, plainTitle, isLegit, WAIT_SITE, litnetFormUrl, authorIdOf, knownLitnetAuthorId, LANA_LITNET_PROFILE, hostContactRoute } from '../piracy.js';
import { scan, scanState, findContacts, recheckFromSearch } from '../piracyscan.js';
import { mailSvc } from './mail.js';
import { activeCue, makeCueConfig } from '../piracy-public-cue.js';
import { publicEvidenceUrl, exactEvidenceKey, makeEvidence, claimAllowed, groupEvidence, evidencePriority, evidenceLabel, mergeObservation } from '../piracy-evidence.js';

import { queueFacts, queueGroups, QUEUE_FILTERS } from '../piracy-queue.js';
import { HISTORY_TYPES, HISTORY_CHANNELS, historyEntry, historyOf, legacyHistory, hasRecordedContact, historyReview } from '../piracy-history.js';

let queueFilter = 'active', queueBook = '';
const app = () => window.__app;
const P = { contacts: {} }; // почты, которые сейчас ищутся: id → true
const bookOf = (c, f) => { const b = (c.wbooks || []).find((x) => x.id === f.bookId); return { title: b?.title || f.title, link: publicEvidenceUrl(b?.direct?.link)||'' }; };
// подпись писем — псевдоним (без ФИО), почта для ответа — адрес для ответов сервиса писем
const meOf = (c) => ({ pen: c.settings.pseudonym || '', email: mailSvc().replyTo || c.settings.piracy?.me?.email || '', name: c.settings.piracy?.me?.name || '' });
const canSend = () => { const m = mailSvc(); return m.ready && m.v >= 5; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Отправить претензию по находке через сервис писем (с адреса сайта): новая → сайту (нет почты сайта — сразу хостингу), «сайт не ответил» → хостингу.
// Возвращает 'site' | 'host' | '' (некому писать или рано)
export async function sendClaim(a, id) {
  let f = get(id); if (!claimAllowed(f)) return '';
  const c = a.ctx(), st = nextStep(f, c.today);
  if (!st || st.wait || !['site', 'host'].includes(st.k)) return '';
  if (!f.contacts || f.contacts.v !== 2) { const ct = await findContacts(f); await patch(get(id) || f, { contacts: ct }); f = { ...(get(id) || f), contacts: ct }; }
  if (!claimAllowed(get(id))) return '';
  if (historyReview(get(id))) return '';
  const ct = f.contacts, route = hostContactRoute(ct);
  // Никогда не объединяем с адресами регистратора: он не может удалить файлы сайта.
  const hostTo = route.to;
  const k = st.k === 'site' && (ct.site || []).length ? 'site' : hostTo.length ? 'host' : '';
  if (!k) return '';
  const L = (k === 'host' ? letterHost : letterSite)(f, bookOf(c, f), meOf(c), c.today);
  const r = await mailSvc().call({ op: 'claim', to: k === 'host' ? hostTo : ct.site, subject: L.subject, text: L.body });
  if (!r?.ok) return '';
  const now = new Date().toISOString();
  await patch(get(id) || f, k === 'host' ? { status: 'host', hostAt: now, goneMaybe: false, via: 'service' } : { status: 'sent', sentAt: now, via: 'service' });
  return k;
}
// Всем, кому пора: новым уверенным находкам и тем, где сайт не ответил. only — только эти id
export async function sendAllClaims(a, { onStep } = {}) {
  const c = a.ctx(), list = (c.data.w_piracy || []).filter((f) => { const s = nextStep(f, c.today); return claimAllowed(f) && s && !s.wait && ['site', 'host'].includes(s.k) && !f.goneMaybe; });
  let n = 0, miss = 0;
  for (const f of list) { onStep?.(`Отправляю: ${f.host}…`); try { (await sendClaim(a, f.id)) ? n++ : miss++; } catch { miss++; } await sleep(1500); }
  return { n, miss };
}
// Круглосуточный поиск: задание сервису писем (он ищет по таймеру, даже когда Мастерская закрыта) и его находки → w_piracy.
// Вызывается при открытии Мастерской и раздела; сервис старее версии 6 — ищет сама Мастерская, как раньше.
let srvBusy = false;
export async function syncServer(a) {
  if (srvBusy || typeof window === 'undefined' || /^(localhost|127\.)/.test(location.hostname)) return null;
  for (let i = 0; i < 10 && !mailSvc().v; i++) await sleep(1000);
  const m = mailSvc();
  if (!m.ready || m.v < 6) return null;
  srvBusy = true;
  try {
    const c = a.ctx(), cfg0 = c.settings.piracy || {}, mine = c.data.w_piracy || [];
    const books = (c.wbooks || []).filter((b) => b.title && b.status !== 'idea').map((b) => ({ id: b.id, title: plainTitle(b.title), q: searchQueries(b.title, c.settings.pseudonym || '') }));
    const cfg = { on: !cfg0.off, auto: false, author: c.settings.pseudonym || '', books, engines: ENGINES.slice(0, 2).map(([, mk]) => mk('')), legit: LEGIT, hint: PIRATE_HINT.source, words: PIRATE_WORDS.source, known: mine.filter((f) => f.status !== 'skip').map((f) => f.host + '|' + f.bookId), skipUrls: mine.filter((f) => f.status === 'skip').map((f) => f.url) };
    const r = await m.call({ op: 'piracy', cfg });
    let added = 0;
    for (const f of r.finds || []) {
      const all = a.ctx().data.w_piracy || [];
      const e=makeEvidence(f,{source:'Круглосуточный поиск',at:f.foundAt||new Date().toISOString(),original:c.wbooks.find(x=>x.id===f.bookId)?.direct?.link||''});
      if(!e)continue;
      const previous=all.find(x=>x.bookId===f.bookId&&exactEvidenceKey(x.url)===exactEvidenceKey(e.url));
      if(previous){
        if(Date.parse(e.at)>Date.parse(previous.checkedAt||previous.foundAt||0)){
          const changed=mergeObservation(previous,e,'server');
          await a.store.patch('w_piracy',previous.id,{evidence:changed.evidence,checkedAt:changed.checkedAt,...(changed.status!==previous.status?{status:changed.status,sure:changed.sure,back:changed.back,ownerEvidence:changed.ownerEvidence,goneMaybe:changed.goneMaybe,why:changed.why}:{})});
        }
        continue;
      }
      await a.store.put('w_piracy',{id:findId(e.url+'|'+f.bookId),url:e.url,host:hostOf(e.url),bookId:f.bookId,title:f.title,why:'Найдено в поиске; нужна проверка владельцем.',sure:false,status:'new',via:'server',foundAt:e.at,checkedAt:e.at,evidence:e});added++;
    }
    // сервис отчитался недавно — своя проверка в браузере сегодня не нужна
    // сервис нашёл что-то за 36 часов — своя проверка в браузере не нужна; сервис не может искать — ищет сам браузер, ошибку сервиса не показываем
    const okAt = r.okAt || '';
    // поиск Яндекса (сервис 10+, по ночам): работает / нет разрешения — строкой в «Пиратах»
    const ya = r.yOk && Date.now() - Date.parse(r.yOk) < 48 * 3600e3 ? 'ok:' + r.yOk : r.yErr ? 'err:' + r.yErr : '';
    if (ya !== (a.ctx().settings.piracy?.ya || '')) await a.store.saveSettings({ piracy: { ...(a.ctx().settings.piracy || {}), ya } });
    if (okAt && Date.now() - Date.parse(okAt) < 36 * 3600e3) await a.store.saveSettings({ piracy: { ...(a.ctx().settings.piracy || {}), at: okAt, engine: 'круглосуточно', books: books.length, err: '', srv: true } });
    else if (a.ctx().settings.piracy?.srv) await a.store.saveSettings({ piracy: { ...(a.ctx().settings.piracy || {}), srv: false, err: '', at: '' } });
    return { added };
  } catch (e) { console.warn('Круглосуточный поиск:', e); return null; } finally { srvBusy = false; }
}
let srvArmed = false;
export function autoServer(a) {
  if (srvArmed || a.store.mode !== 'firebase' || !(a.store.data?.w_books || []).length) return;
  srvArmed = true;
  setTimeout(() => syncServer(a), 4000);
}

// Backward-compatible import; automatic discovery never dispatches complaints.
export async function autoSend() { return null; }
const when = (iso) => (iso ? fmtDate(iso.slice(0, 10)) : '');

function row(c, f) {
  let st; try { st = nextStep(f,c.today); } catch { st = null; }
  const done = f.status === 'gone' || f.status === 'skip', q = queueFacts(f,c.today);
  const act = !claimAllowed(f) && !done ? `<button class="primary" data-act="pr.mine" data-id="${esc(f.id)}">Проверить находку</button>`
    : !st ? '' : st.k === 'site' ? `<button class="primary" data-act="pr.write" data-id="${f.id}" data-k="site">Написать сайту</button>`
    : st.k === 'host' && !st.wait ? `<button class="primary" data-act="pr.write" data-id="${f.id}" data-k="host">Проверить оператора IP</button>`
    : st.k === 'search' && !st.wait ? `<button class="primary" data-act="pr.search" data-id="${f.id}">Убрать из поиска</button>`
    : st.k === 'litnet' ? `<button class="primary" data-act="pr.litnet" data-id="${f.id}">В Литнет</button>`
    : st.k === 'confirm' ? `<div class="pr-yn"><button class="primary" data-act="pr.gone" data-id="${f.id}">Да, удалили</button><button class="small-btn" data-act="pr.still" data-id="${f.id}">Нет, висит</button></div>` : '';
  const last = q.last ? `Последнее обращение: ${q.last.to} · ${when(q.last.at)}` : 'Обращения не отмечены';
  const time = done ? (f.status==='gone' ? (f.goneAt ? `Отмечено ${when(f.goneAt)}`:'Дата удаления не указана') : 'Ложное совпадение / не пират по отметке владельца') :
    q.responseDue ? `${q.overdue?'Просрочено с':'Срок ответа'} ${when(q.responseDue)}` :
    !q.dateKnown ? 'Дата обращения неизвестна' : st?.k==='done' ? 'Ждем результата · срок ответа не указан' :
    st?.k==='confirm' ? 'Нужна повторная проверка' : st?.k==='history' ? 'Проверить историю перед следующим обращением' : '';
  const check = ({'uncheckable':'Не удалось проверить выдачу','not-observed':'В выдаче не найдено · удаление не подтверждено','search-hit':'Адрес найден в выдаче'})[q.checkState] || (f.checkedAt?'Последнее наблюдение в поиске':'Проверка выдачи не отмечена');
  return `<div class="item pr-item">
    <div class="row between pr-row-main" style="gap:12px;align-items:flex-start">
      <div style="min-width:0"><b>${esc(f.host)}</b> <span class="small muted">· ${esc(f.title)}</span>
        <div class="pr-evidence"><span class="badge">${esc(q.label)}</span>${q.overdue?'<span class="badge pr-overdue">Просрочено</span>':''}</div>
        <div class="small muted pr-facts">${esc([last,time].filter(Boolean).join(' · '))}</div>
        ${q.reply?`<div class="small pr-facts">Ответ · ${esc(when(q.reply.day))}: ${esc(q.reply.note.slice(0,160))}${q.reply.note.length>160?'…':''}</div>`:''}
        ${q.manualCheck?`<div class="small muted pr-facts">Проверка · ${esc(when(q.manualCheck.day))}: ${esc(q.manualCheck.note.slice(0,160))}${q.manualCheck.note.length>160?'…':''}</div>`:''}
        <div class="small muted pr-facts">${esc([check,q.checkAt?when(q.checkAt):'',q.eligible?(q.recheckFrom?'Повторная проверка выдачи не ранее '+when(q.recheckFrom):'Повторная проверка: дата не известна'):''].filter(Boolean).join(' · '))}</div></div>
      ${act}
    </div>
    <div class="row small" style="gap:14px;margin-top:6px;flex-wrap:wrap">
      ${publicEvidenceUrl(f.url)?`<a href="${esc(publicEvidenceUrl(f.url))}" target="_blank" rel="noopener noreferrer">Открыть страницу</a>`:''}
      <button class="link" data-act="pr.evidence" data-id="${esc(f.id)}">Доказательства</button>
      <button class="link" data-act="pr.history" data-id="${esc(f.id)}">История обращений${historyOf(f).length?` · ${historyOf(f).length}`:''}</button>
      ${done ? '' : `
      ${st?.k !== 'litnet' && !f.litnetAt && !hasRecordedContact(f,'litnet') && !historyReview(f) && claimAllowed(f) ? `<button class="link" data-act="pr.litnet" data-id="${f.id}">В Литнет</button>` : ''}
      ${f.status && f.status !== 'new' ? `<button class="link" data-act="pr.write" data-id="${f.id}" data-k="formal">Официальное заявление</button>${st?.k !== 'confirm' ? `<button class="link" data-act="pr.gone" data-id="${f.id}">Удалили</button>` : ''}` : ''}
      ${f.status==='new'&&historyReview(f)?`<button class="link" data-act="pr.gone" data-id="${esc(f.id)}">Удалили</button>`:''}
      ${st?.k === 'done' ? `<button class="link" data-act="pr.more" data-id="${f.id}">Что ещё можно</button>` : ''}
      <button class="link" data-act="pr.skip" data-id="${f.id}">Это не пират</button>`}
    </div></div>`;
}

export function piracyView(a) {
  const c = a.ctx(), rows = c.data.w_piracy || [], all = rows.filter((f) => f.status !== 'skip'), cfg = c.settings.piracy || {};
  const by = (ks) => all.filter((f) => ks.includes(f.status || 'new')).sort((x, y) => evidencePriority(x)-evidencePriority(y)||(y.foundAt||'').localeCompare(x.foundAt||''));
  const fresh = by(['new']).filter(f=>!historyReview(f)), work = [...by(['sent','host','search']),...by(['new']).filter(historyReview)], gone = by(['gone']);
  const overdue = all.filter(f=>queueFacts(f,c.today).overdue).length;
  const ask0=fresh.filter(f=>queueFacts(f,c.today).needsReview);
  const books = [...new Map(rows.filter(f=>f.bookId).map(f=>[f.bookId,plainTitle(f.title||'Книга')])).entries()];
  if(queueBook && !books.some(([id])=>id===queueBook))queueBook='';
  const groups = queueGroups(rows,c.today,{filter:queueFilter,book:queueBook});
  const visibleCount = groups.reduce((n,g)=>n+g.rows.length,0);
  const svc = mailSvc(), send = svc.ready && svc.v >= 5;
  const due = all.filter((f) => { const x = nextStep(f, c.today); return claimAllowed(f) && x && !x.wait && ['site', 'host'].includes(x.k) && !f.goneMaybe; }).length;
  const state = scanState.busy ? esc(scanState.step || 'Ищу…') : cfg.at ? `${cfg.srv ? 'Ищу круглосуточно · последняя проверка' : 'Проверено'} ${when(cfg.at)}: ${cfg.books || 0} ${plural(cfg.books || 0, ['книга', 'книги', 'книг'])}${cfg.engine && !cfg.srv ? ` · ${esc(cfg.engine)}` : ''}${cfg.err ? ` · ${esc(cfg.err)}` : ''}${String(cfg.ya || '').startsWith('ok') ? ` · Яндекс ищет по ночам${cfg.ya.length > 3 ? ` (последний раз ${when(cfg.ya.slice(3))})` : ''}` : String(cfg.ya || '').startsWith('err:') ? ` · Яндекс: ${esc(cfg.ya.slice(4))}` : ''}` : 'Ещё не проверяла — первая проверка начнётся сама';
  return `<div class="card" style="margin-top:14px">
    <div class="row between"><h2 style="margin:0">Поиск пиратских копий</h2><button class="small-btn" data-act="pr.scan"${scanState.busy ? ' disabled' : ''}>${scanState.busy ? 'Ищу…' : 'Проверить сейчас'}</button></div>
    <p class="small muted" style="margin:6px 0 12px" id="pr-state">${state}</p>
    ${cuePanel(c,cfg)}
    <div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><div class="k">Новые</div><div class="v">${fresh.length}</div><div class="s">${ask0.length ? `из них проверить: ${ask0.length}` : 'проверить действия'}</div></div>
      <div><div class="k">В работе</div><div class="v">${work.length}</div><div class="s">${overdue?overdue+' просрочено':'без просрочек'}</div></div>
      <div><div class="k">Удалено</div><div class="v">${gone.length}</div><div class="s">за всё время</div></div></div>
    ${send?`<p class="small muted">Поиск идёт сам. Письма и жалобы — только после подтверждения.</p>${due?`<button class="primary" data-act="pr.sendAll">Проверить отправку · ${due}</button>`:''}`:''}
    ${svc.ready && svc.v >= 6 ? '' : `<p class="small" style="margin:12px 0 0">${svc.ready ? `Чтобы поиск шёл круглосуточно, даже когда Мастерская закрыта, а претензии уходили отсюда одной кнопкой, обновите программу сервиса писем: Сайт → Почта → «Скопировать программу» → Яндекс Облако → Cloud Functions → lana-mail → Редактор → index.js → вставить → «Сохранить изменения». И там же в настройках функции поставьте «Таймаут» 60 секунд.` : 'Круглосуточный поиск и отправка одной кнопкой работают через сервис писем — подключите его в разделе Сайт → Почта.'} Пока ищу сама, когда Мастерская открыта${send ? '' : ', а письма открываются в вашей почте'}.</p>`}
  </div>
  <div class="card">
    <div class="row between"><h2 style="margin:0">Очередь по адресам</h2><span class="small muted">${visibleCount} ${plural(visibleCount,['адрес','адреса','адресов'])}</span></div>
    <div class="pr-filters">
      <label>Статус<select aria-label="Статус находки" data-chg="pr.queueFilter">${QUEUE_FILTERS.map(([id,label])=>`<option value="${id}"${queueFilter===id?' selected':''}>${esc(label)}</option>`).join('')}</select></label>
      <label>Книга<select aria-label="Книга" data-chg="pr.queueBook"><option value="">Все книги</option>${books.map(([id,title])=>`<option value="${esc(id)}"${queueBook===id?' selected':''}>${esc(title)}</option>`).join('')}</select></label>
    </div>
    <p class="small muted">Сначала просроченные обращения, затем свежие платные главы и полные копии. Выдача не доказывает нарушение. Дата повторной проверки означает только возможность проверки в очереди поиска.</p>
    <div class="list">${groups.length ? groupedRows(c,groups) : '<p class="muted">Нет адресов по этому фильтру.</p>'}</div>
  </div>
  ${fold('pr-how', 'Как это работает', `<div class="small" style="line-height:1.7">
    <p style="margin:0 0 8px">Каждый день каждая книга ищется в поисковиках («читать онлайн бесплатно», «скачать fb2») и показывает чужие сайты с вашим текстом. Ваши площадки и магазины не считаются.</p>
    <p style="margin:0 0 8px"><b>1. Досудебная претензия сайту</b> — от имени автора (псевдоним), без ваших личных данных. Почту сайта и его хостинга нахожу сама. Срок — 24 часа (ст. 15.7 закона № 149-ФЗ, ст. 1253.1 ГК РФ). Перед письмом откройте «Доказательства» и при необходимости приложите свой снимок. Он остаётся в вашем аккаунте.</p>
    <p style="margin:0 0 8px"><b>2. Через ${WAIT_SITE} дня — оператору IP или подтвержденному хостингу.</b> Данные доменного регистратора — отдельная справка, не контакт хостинга. Если сайт скрыт CDN/прокси, используйте его форму жалоб или найдите исходный сервер. Получатель по IP не всегда хранит сам контент.</p>
    <p style="margin:0 0 8px"><b>3. Поисковики.</b> Если не помогло — заявка в Google и Яндекс, чтобы страницу убрали из поиска: без поиска её почти никто не найдёт.</p>
    <p style="margin:0">Дальше — только суд (блокировка сайта через Мосгорсуд и компенсация по ст. 1301 ГК РФ); тут нужен юрист. Письма — шаблоны, не юридическая консультация. Если книга на Литнете по эксклюзивному договору, спросите и поддержку Литнета: у них есть своя защита от пиратов.</p></div>`)}
  <p class="small" style="margin:12px 0 0;display:flex;gap:16px;flex-wrap:wrap"><button class="link" data-act="pr.add">+ Добавить ссылку вручную</button>${all.some(f=>f.ownerEvidence?.at && f.status !== 'gone') ? '<button class="link" data-act="pr.copyNika">Скопировать сводку для Ники</button>' : ''}</p>`;
}

const patch = (f,p)=>app().store.patch('w_piracy',f.id,p);
const get = (id) => (app().ctx().data.w_piracy || []).find((f) => f.id === id);

acts['pr.copyNika'] = async () => {
  const all=app().ctx().data.w_piracy||[];
  const eligible=all.filter(f=>['full','paid'].includes(f.ownerEvidence?.kind)&&f.ownerEvidence?.at&&!['gone','skip'].includes(f.status)&&publicEvidenceUrl(f.url));
  const groups=groupEvidence(eligible.sort((a,b)=>evidencePriority(a)-evidencePriority(b))).slice(0,20);
  if(!groups.length){toast('Нет проверенных копий для сводки');return false;}
  const rows=groups.map(list=>list.slice(0,10).map(f=>({
    book:String(f.title||'').slice(0,200),url:publicEvidenceUrl(f.url),original:publicEvidenceUrl(f.evidence?.original),
    kind:f.ownerEvidence.kind,status:f.status||'new',foundAt:f.foundAt||null,verifiedAt:f.ownerEvidence.at,checkedAt:f.checkedAt||null,
    checkState:f.checkState||null,hasScreenshot:!!f.ownerScreenshot
  })));
  const ok=await copyRich('Мастерская · подтвержденные копии · не отправлять претензии автоматически\n'+JSON.stringify(rows,null,2));
  if(ok)toast('Сводка скопирована. Ничего не отправлено.');
  return false;
};

acts['pr.scan'] = () => {
  const a = app();
  scan(a, { onStep: (t) => { const el = document.getElementById('pr-state'); if (el && t) el.textContent = t; } })
    .then((r) => { if (r) toast(r.err && !r.added ? r.err : r.added ? `Найдено новых копий: ${r.added}` : 'Новых копий не найдено'); a.rerender(); });
  setTimeout(() => a.rerender(), 50);
  return false;
};
acts['pr.sendAll'] = async () => {
  const a = app();
  if(!await ask('Отправить претензии по проверенным вами находкам? Сомнительные не попадут в отправку.','Отправить претензии'))return false;
  sendAllClaims(a, { onStep: (t) => { const el = document.getElementById('pr-state'); if (el) el.textContent = t; } })
    .then((r) => { toast(r.n ? `Отправлено претензий: ${r.n}${r.miss ? ` · без почты: ${r.miss} — откройте их вручную` : ''}` : 'Отправить не удалось: у этих сайтов не нашлось почты — откройте их вручную'); a.rerender(); });
  return false;
};
changes['pr.auto'] = async (v, el) => { const a = app(); await a.store.saveSettings({ piracy: { ...(a.ctx().settings.piracy || {}), auto: !!el.checked } }); };
acts['pr.add'] = () => {
  const a = app(), c = a.ctx(), books = (c.wbooks || []).filter((b) => b.status !== 'idea');
  openSheet('Пиратская копия', `<label>Ссылка на страницу с книгой</label><input name="url" type="url" required placeholder="https://…">
    <label>Книга</label><select name="book">${books.map((b) => `<option value="${b.id}">${esc(b.title)}</option>`).join('')}</select>`, async (fd) => {
    const url = publicEvidenceUrl(fd.get('url')), host = hostOf(url), b = books.find((x) => x.id === fd.get('book'));
    if (!host || !b) { toast('Проверьте ссылку'); return false; }
    if (isLegit(host) && !(await ask(`${host} — известный магазин или соцсеть. Всё равно добавить?`, 'Добавить'))) return false;
    if((a.ctx().data.w_piracy||[]).some(x=>x.bookId===b.id&&exactEvidenceKey(x.url)===exactEvidenceKey(url))){toast('Этот адрес уже есть у этой книги.');return false;}
    await a.store.put('w_piracy', { id:findId(url+'|'+b.id),url,host,bookId:b.id,title:plainTitle(b.title),why:'Добавлено вручную; нужна проверка владельцем.',sure:false,status:'new',foundAt:new Date().toISOString() });
  }, { submitText: 'Добавить' });
  return false;
};
// окно письма: почты (ищутся при открытии), текст, «Открыть в почте» / «Скопировать», потом — «Отправила»
acts['pr.write'] = (d) => {
  const a = app(), c = a.ctx(), f = get(d.id);
  if (!claimAllowed(f)) {toast('Сначала подтвердите, что именно выложено.');return false;}
  const k = d.k;
  const reviewed = d.reviewed === true ? JSON.stringify(historyOf(f)) : '';
  if (k !== 'formal' && historyReview(f) && !reviewed) {toast('Обращение уже записано. Проверьте историю, прежде чем отправлять новое.');return false;}
  const letter = (verifiedHost = false) => k === 'host'
    ? letterHost(f, bookOf(c, f), meOf(c), c.today, { verifiedHost })
    : (k === 'formal' ? letterFormal : letterSite)(f, bookOf(c, f), meOf(c), c.today);
  let L = letter();
  const toOf = (ct) => (k === 'host' ? hostContactRoute(ct).to : ct?.site || []);
  const mailBox = (ct) => {
    if (!ct) return `<p class="small muted" id="pr-to">Ищу почту ${k === 'host' ? 'хостинга' : 'сайта'}…</p>`;
    const to = toOf(ct), route = k === 'host' ? hostContactRoute(ct) : null;
    const who = k === 'host' ? [ct.hostName ? `оператор IP: ${ct.hostName}` : '', ct.ip ? `IP ${ct.ip}` : ''].filter(Boolean).join(' · ') : '';
    return `<div id="pr-to">${to.length ? `<p class="small" style="margin:0 0 6px">Кому: <b>${esc(to.join(', '))}</b>${who ? ` <span class="muted">· ${esc(who)}</span>` : ''}</p>
        <p style="margin:0 0 4px"><a class="small-btn" ${k === 'host' ? 'id="pr-host-mailto" ' : ''}href="${esc(mailto(to, L))}" target="_blank" rel="noopener">Открыть в почте</a></p>`
      : `<p class="small" style="margin:0 0 6px">${k === 'host' ? 'Подтвержденный адрес для отправки не найден.' : 'Почты на сайте не нашла — проверьте страницу «Правообладателям» или форму связи.'}</p>`}
      ${k === 'host' ? `<p class="small muted" style="margin:6px 0 0">${esc(route.reason)}</p>
        ${ct.reg?.length ? `<p class="small muted" style="margin:6px 0 0">Регистратор домена: ${esc(ct.regName || 'неизвестен')}, контакты ${esc(ct.reg.join(', '))}. <b>Не отправляем ему требование удалить файлы.</b></p>` : ''}
        ${ct.cf ? `<p class="small">Cloudflare — подайте жалобу <a href="${CF_FORM}" target="_blank" rel="noopener">через официальную форму</a>.</p>` : ''}
        <p class="small"><button type="button" class="link" data-act="pr.refresh" data-id="${f.id}">Повторно проверить контакты</button></p>
        <label style="margin-top:8px">Проверенный вами адрес хостинга (не регистратора), если есть</label>
        <input id="pr-manual-email" type="email" autocomplete="off" placeholder="abuse@hosting.example">
        ` : ''}
      ${k !== 'host' && !to.length ? `<p class="small" style="margin:6px 0 0"><button class="link" type="button" data-act="pr.write" data-id="${f.id}" data-k="host">Проверить IP-провайдера</button></p>` : ''}</div>`;
  };
  openSheet(k === 'host' ? `Оператор IP / хостинг · ${f.host}` : k === 'formal' ? `Заявление · ${f.host}` : `Сайту · ${f.host}`, `${mailBox(f.contacts)}
    ${k !== 'host' ? '<label for="pr-manual-email">Вручную проверенный адрес сайта</label><input id="pr-manual-email" type="email" placeholder="abuse@example.org">' : ''}
    ${k === 'host' ? '<label class="d-check small"><input type="checkbox" id="pr-verified-host"> Я проверила: этот получатель действительно размещает незаконную копию на своих серверах. Использовать прямое требование об удалении.</label>' : ''}
    <label style="margin-top:10px">Тема</label><input id="pr-subj" value="${esc(L.subject)}" readonly>
    <label>Письмо</label><textarea id="pr-body" rows="12" style="font-size:14px;line-height:1.5">${esc(L.body)}</textarea>
    <p class="small" style="margin:8px 0 0"><button class="link" type="button" data-act="pr.copy">${ic('copy')} Скопировать письмо</button></p>
    ${k === 'formal' ? '<p class="small muted" style="margin:8px 0 0">По закону в заявлении указывают паспортные данные и телефон — впишите их сами вместо квадратных скобок.</p>' :
      '<label class="d-check small"><input type="checkbox" id="pr-manual-confirm"> Я уже отправила письмо самостоятельно или подала жалобу через форму (повторно не отправлять)</label>'}`,
  k === 'formal' ? null : async () => {
    if(!claimAllowed(get(f.id))||(historyReview(get(f.id))&&reviewed!==JSON.stringify(historyOf(get(f.id))))){toast('Находка требует проверки или обращение уже записано.');return false;}
    const ct = (get(f.id) || f).contacts;
    const override = (document.getElementById('pr-manual-email')?.value || '').trim().toLowerCase();
    if (override && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(override)) { toast('Укажите корректный email проверенного хостинга'); return false; }
    const to = override ? [override] : toOf(ct);
    const sentManually = !!document.getElementById('pr-manual-confirm')?.checked;
    if (!sentManually && canSend() && !to.length) { toast('Получатель не найден. Укажите проверенный адрес или подайте жалобу через форму, затем подтвердите вручную.'); return false; }
    if (!sentManually && !canSend()) { toast('Сначала отправьте жалобу, затем подтвердите отправку галочкой.'); return false; }
    if (!sentManually && canSend() && to.length) {
      const body = document.getElementById('pr-body')?.value || L.body;
      let r; try { r = await mailSvc().call({ op: 'claim', to, subject: L.subject, text: body }); } catch (e) { toast('Не отправилось: ' + e.message); return false; }
      if (!r?.ok) { toast('Письмо не принято почтой адресата — откройте в своей почте'); return false; }
    }
    await patch(get(f.id) || f, k === 'host' ? { status: 'host', hostAt: new Date().toISOString(), goneMaybe: false, via: sentManually ? 'manual' : 'service' } : { status: 'sent', sentAt: new Date().toISOString(), via: sentManually ? 'manual' : 'service' }); toast(k === 'host' ? 'Готово. Через 5 дней напомню проверить' : `Готово. Через ${WAIT_SITE} дня проверю, удалили ли`); },
  { submitText: canSend() ? 'Отправить / отметить' : 'Отправила' });
  if (k === 'host') document.getElementById('pr-verified-host')?.addEventListener('change', (event) => {
    L = letter(!!event.target.checked);
    const body = document.getElementById('pr-body');
    if (body) body.value = L.body;
    const ct = (get(f.id) || f).contacts;
    const to = ct ? toOf(ct) : [];
    const mailLink = document.getElementById('pr-host-mailto');
    if (mailLink && to.length) mailLink.href = mailto(to, L);
  });
  if ((!f.contacts || f.contacts.v !== 2) && !P.contacts[f.id]) {
    P.contacts[f.id] = true;
    findContacts(f).then(async (ct) => {
      delete P.contacts[f.id];
      const el = document.getElementById('pr-to');
      if (el) el.outerHTML = mailBox(ct);
      await patch(get(f.id) || f, { contacts: ct });
    }).catch(() => { delete P.contacts[f.id]; const el = document.getElementById('pr-to'); if (el) el.textContent = 'Почту найти не получилось — проверьте интернет.'; });
  }
  return false;
};
acts['pr.refresh'] = async (d) => {
  const f = get(d.id); if (!claimAllowed(f)) return false;
  toast('Проверяю контакты по IP и RDAP…');
  try {
    const ct = await findContacts(f);
    await patch(get(f.id) || f, { contacts: ct });
    acts['pr.write']({ id: f.id, k: 'host' });
  } catch (e) { toast('Не удалось обновить контакты: ' + e.message); }
  return false;
};
acts['pr.copy'] = () => { copyRich(document.getElementById('pr-body')?.value || ''); toast('Письмо скопировано'); return false; };
acts['pr.search'] = (d) => {
  const f = get(d.id);
  if (!claimAllowed(f)||(historyReview(f)&&d.reviewed!==true)) return false;
  const reviewed=JSON.stringify(historyOf(f));
  openSheet(`Убрать из поиска · ${f.host}`, `<p class="small">Поисковики убирают страницу из выдачи по заявке автора. В форме понадобятся: ссылка на пиратскую страницу, ссылка на вашу книгу и ваше имя.</p>
    <label>Пиратская страница</label><input value="${esc(f.url)}" readonly onclick="this.select()">
    <label>Ваша книга</label><input value="${esc(bookOf(app().ctx(), f).link || 'ссылка на книгу на Литнете')}" readonly onclick="this.select()">
    <p style="margin:12px 0 0;display:flex;gap:10px;flex-wrap:wrap">${SEARCH_FORMS.map(([t, u]) => `<a class="small-btn" href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`).join('')}</p>`,
  async () => { const latest=get(f.id);if(!claimAllowed(latest)||reviewed!==JSON.stringify(historyOf(latest))){toast('История изменилась. Проверьте карточку еще раз.');return false;} await patch(latest, { status: 'search', searchAt: new Date().toISOString() }); }, { submitText: 'Подала заявки' });
  return false;
};
// «Нет, висит»: проверка ошиблась — цепочка идёт дальше, неделю не спрашиваем снова
acts['pr.still'] = async (d) => { const f = get(d.id); if (!f) return false; await patch(f, { goneMaybe: false, stillAt: new Date().toISOString() });
  const s = nextStep({ ...f, goneMaybe: false, stillAt: new Date().toISOString() }, app().ctx().today); toast(`Поняла — давим дальше${s && !s.wait ? `: ${s.text.charAt(0).toLowerCase() + s.text.slice(1)}` : ''}`); };
// Литнет: форма «Пиратские ресурсы» уже заполнена — ID автора, книга, псевдоним, все живые пиратские ссылки на эту книгу
acts['pr.litnet'] = (d) => {
  const a = app(), c = a.ctx(), f = get(d.id); if (!claimAllowed(f)||(historyReview(f)&&d.reviewed!==true)) return false;
  const reviewed=JSON.stringify(historyOf(f));
  const live = d.reviewed===true?[f]:(c.data.w_piracy || []).filter((x) => x.bookId === f.bookId && !['gone', 'skip'].includes(x.status) && claimAllowed(x) && !x.litnetAt && !historyReview(x));
  if(!live.length){toast('Все обращения уже отмечены или требуют проверки.');return false;}
  const urls = [...new Set(live.map((x) => x.url))], pen = c.settings.pseudonym || '', title = bookOf(c, f).title;
  let id = authorIdOf(c.settings.piracy?.litnetId || '', pen) || knownLitnetAuthorId(pen);
  const href = () => litnetFormUrl({ authorId: id, title, pen, urls });
  openSheet(`Литнету · «${plainTitle(title)}»`, `<p class="small" style="margin-top:0">Литнет сам добивается удаления копий своих книг — у него соглашение с ассоциацией правообладателей. Форма откроется уже заполненной: ваш ID, книга, псевдоним и ${urls.length} ${plural(urls.length, ['ссылка', 'ссылки', 'ссылок'])} на пиратские страницы — останется нажать «Отправить».</p>
    <label for="pr-lid">Ваш ID на Литнете</label><input id="pr-lid" inputmode="numeric" autocomplete="off" value="${esc(id)}" placeholder="${id ? '' : 'ищу на странице вашей книги…'}">
    <p class="small muted" style="margin:4px 0 0" id="pr-lid-h">${id ? (id === knownLitnetAuthorId(pen) ? `Профиль Литнета: <a href="${LANA_LITNET_PROFILE}" target="_blank" rel="noopener">проверить ID ${esc(id)}</a>.` : `ID ${esc(id)} — проверьте его в адресе своего профиля.`) : 'Если не найду: Литнет → «Моя страница» → цифры после «-u» в адресе.'}</p>
    <p style="margin:14px 0 0"><a class="small-btn" id="pr-lform" href="${esc(href())}" target="_blank" rel="noopener">Открыть форму Литнета</a></p>
    <p class="small muted" style="margin:10px 0 0">Литнет принимает жалобы на платные книги, выложенные целиком.</p>`,
  async () => {
    if (!id) { toast('Нужен ваш ID на Литнете'); return false; }
    if(!claimAllowed(get(f.id))||reviewed!==JSON.stringify(historyOf(get(f.id)))){toast('История изменилась. Проверьте карточку еще раз.');return false;}
    if(d.reviewed!==true&&live.some(x=>{const current=get(x.id);return !claimAllowed(current)||current.litnetAt||historyReview(current);})){toast('Состав обращений изменился. Откройте форму заново.');return false;}
    const now = new Date().toISOString(), st = a.ctx().settings.piracy || {};
    if (st.litnetId !== id) await a.store.saveSettings({ piracy: { ...st, litnetId: id } });
    for (const x of live) await patch(get(x.id) || x, { litnetAt: now });
    toast('Отмечено: Литнету отправлено');
  }, { submitText: 'Отправила' });
  const inp = document.getElementById('pr-lid'), link = document.getElementById('pr-lform');
  const upd = () => { id = authorIdOf(inp.value, pen); link.href = href(); };
  inp?.addEventListener('input', upd);
  return false;
};
acts['pr.litnetAgain']=d=>acts['pr.litnet']({...d,reviewed:true});
// Всё отправлено, а копия висит: последние рычаги
acts['pr.more'] = (d) => {
  const f = get(d.id); if (!f) return false;
  openSheet(`Если ${f.host} не удаляет`, `<div class="pr-more">
    <p><b>Литнет.</b> ${f.litnetAt ? `Жалоба подана ${when(f.litnetAt)}. Если с тех пор прошло больше двух недель — подайте ещё раз.` : 'Жалоба ещё не подана.'} <button class="link" data-act="pr.litnetAgain" data-id="${f.id}">Открыть форму</button></p>
    <p><b>Cloudflare.</b> Если сайт за Cloudflare, жалоба через <a href="${CF_FORM}" target="_blank" rel="noopener">abuse.cloudflare.com</a> — Cloudflare передаёт её настоящему хостингу.</p>
    <p><b>Поисковики — повторно.</b> Если страница снова в выдаче, подайте заявки ещё раз: ${SEARCH_FORMS.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(t.split(' — ')[0])}</a>`).join(', ')}.</p>
    <p><b>Блокировка сайта.</b> По заявлению правообладателя Московский городской суд принимает предварительные обеспечительные меры (ст. 144.1 ГПК РФ), и доступ к сайту ограничивают; при повторном нарушении — навсегда (ст. 15.6 закона № 149-ФЗ). Это делают через юриста; сохранённые доказательства и отправленные претензии пригодятся.</p></div>`, null);
  return false;
};
acts['pr.gone'] = async (d) => { const f = get(d.id); if (f) { await patch(f, { status: 'gone', goneAt: new Date().toISOString(), goneMaybe: false }); toast('Отлично — убрала в «Удалено»', { undo: () => patch(get(d.id), { status: f.status, goneAt: null, goneMaybe: f.goneMaybe || false }) }); } };
// «Это не пират» (не её книга или законный фрагмент): прячется только эта страница — другие страницы этого же сайта по-прежнему находятся
acts['pr.skip'] = async (d) => {
  const f = get(d.id);
  if (!f) return;
  await patch(f, { status: 'skip', skipLen: 0, skipCheckAt: new Date().toISOString() });
  toast('Эту страницу больше не показываю. Другие страницы этого сайта буду находить, как обычно', { undo: () => patch(get(d.id), { status: f.status || 'new' }) });
};

function groupedRows(c,groups){
  return groups.map(({rows,total})=>total===1?row(c,rows[0]):`<div class="pr-group"><div class="small muted" style="padding:8px">Связанные владельцем адреса · ${rows.length} из ${total}. Статусы проверяются отдельно.</div>${rows.map(f=>row(c,f)).join('')}</div>`).join('');
}
changes['pr.queueFilter'] = v => { if(QUEUE_FILTERS.some(([id])=>id===v))queueFilter=v; app().rerender(); };
changes['pr.queueBook'] = v => { queueBook=v; app().rerender(); };
const attachmentValid=v=>typeof v==='string'&&v.length<=615000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(v);
acts['pr.evidence']=(d)=>{
  const f=get(d.id);if(!f)return false;
  const e=f.evidence||{},shot=f.ownerScreenshot;
  const original=publicEvidenceUrl(e.original||bookOf(app().ctx(),f).link||'');
  const packet=[`Книга: ${f.title||''}`,`Адрес находки: ${publicEvidenceUrl(f.url)||'не указан'}`,`Официальная публикация: ${original||'не указана'}`,`Впервые обнаружено: ${f.foundAt||'неизвестно'}`,`Последнее наблюдение в поиске: ${e.at||'нет данных'}`,`Источник: ${e.snapshot?.source||'нет данных'}`,`Статус: ${evidenceLabel(f)}`,`Снимок страницы: ${attachmentValid(shot?.data)?'приложен владельцем '+shot.at:'не приложен'}`].join('\n');
  const sameBook=app().ctx().data.w_piracy.filter(x=>x.bookId===f.bookId);
  const options=sameBook.some(x=>x.mirrorOf===f.id)?[]:sameBook.filter(x=>x.id!==f.id&&!x.mirrorOf&&publicEvidenceUrl(x.url));
  openSheet('Доказательства · только в вашем аккаунте',`<textarea readonly rows="9">${esc(packet)}</textarea><p class="small">Автоматически сохраняются метаданные выдачи, не снимок страницы и не текст книги. Если вы проверили страницу сами, здесь можно сохранить собственный снимок (PNG/JPG/WebP до 450 КБ). Не добавляйте личные данные.</p>
    ${attachmentValid(shot?.data)?`<p><a download="evidence.${shot.data.startsWith('data:image/jpeg')?'jpg':shot.data.startsWith('data:image/webp')?'webp':'png'}" href="${esc(shot.data)}">Скачать сохранённый снимок</a></p><label><input type="checkbox" name="remove"> Удалить снимок</label>`:''}
    <label for="pr-shot">Приложить снимок</label><input id="pr-shot" type="file" name="shot" accept="image/png,image/jpeg,image/webp">
    <label for="pr-original">Адрес официальной публикации</label><input id="pr-original" type="url" name="original" value="${esc(original)}" placeholder="https://…">
    <label for="pr-mirror">Это зеркало другой находки?</label><select id="pr-mirror" name="mirror"><option value="">Не связывать</option>${options.map(x=>`<option value="${esc(x.id)}"${f.mirrorOf===x.id?' selected':''}>${esc(x.url)}</option>`).join('')}</select>
    <label class="d-check small"><input type="checkbox" name="mirror-confirm"> Я проверила, что выбранные адреса ведут к одной и той же копии.</label><p class="small muted">Ссылки не удаляются, каждая остаётся доступной.</p>`,async fd=>{
    const current=get(d.id);if(!current)return false;
    const raw=String(fd.get('original')||'').trim(),norm=publicEvidenceUrl(raw);
    if(raw&&!norm){toast('Укажите обычную публичную ссылку на официальную публикацию.');return false;}
    const change=fd.get('shot');let image=fd.get('remove')?null:current.ownerScreenshot||null;
    if(change?.size){
      if(change.size>450*1024||!/^image\/(?:png|jpeg|webp)$/i.test(change.type)){toast('Нужен PNG, JPG или WebP до 450 КБ.');return false;}
      const sig=new Uint8Array(await change.slice(0,12).arrayBuffer());
      const valid=change.type==='image/png'&&[137,80,78,71,13,10,26,10].every((v,i)=>sig[i]===v)
        || change.type==='image/jpeg'&&[255,216,255].every((v,i)=>sig[i]===v)
        || change.type==='image/webp'&&String.fromCharCode(...sig.slice(0,4))==='RIFF'&&String.fromCharCode(...sig.slice(8,12))==='WEBP';
      if(!valid){toast('Тип содержимого не совпал с типом картинки.');return false;}
      const data=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(change);});
      if(!attachmentValid(data)){toast('Не удалось прочитать снимок.');return false;}
      image={data,at:new Date().toISOString()};
    }
    const mirror=String(fd.get('mirror')||'');
    if(mirror&&mirror!==current.mirrorOf&&!fd.get('mirror-confirm')){toast('Для связи зеркал подтвердите совпадение.');return false;}
    const rows=app().ctx().data.w_piracy,latest=get(d.id);
    if(!latest||mirror&&(!rows.find(x=>x.id===mirror&&x.bookId===latest.bookId&&!x.mirrorOf&&x.id!==latest.id)||rows.some(x=>x.mirrorOf===latest.id))){toast('Связь изменилась в другом окне. Обновите список.');return false;}
    await patch(latest,{ownerScreenshot:image,mirrorOf:mirror||null,evidence:{...(latest.evidence||{}),original:norm}});
  },{submitText:'Сохранить доказательства'});
  return false;
};
// Record only facts already observed. No sending, proof mutation or removal status.
acts['pr.history']=(d)=>{
  const f=get(d.id);if(!f)return false;
  const entries=[...historyOf(f),...legacyHistory(f)].sort((a,b)=>b.day.localeCompare(a.day));
  const list=entries.map(e=>`<div class="item"><b>${esc(HISTORY_TYPES[e.type])} · ${esc(when(e.day))}</b><div class="small muted">${esc(HISTORY_CHANNELS[e.channel])}</div>${e.note?`<p class="small" style="white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0">${esc(e.note)}</p>`:''}</div>`).join('');
  const sheet=openSheet(`История обращений · ${f.host}`,`<p class="small muted">Только фактические действия и наблюдения. Запись не отправляет письма, не подтверждает нарушение и не отмечает удаление. Если обращение уже состоялось, автоэскалация ждет ручной проверки.</p>
    <div class="list">${list||'<p class="small muted">Истории пока нет.</p>'}</div>
    ${historyReview(f)&&claimAllowed(f)&&!['gone','skip'].includes(f.status)?`<p class="small muted">Подготовить новое обращение после проверки истории:</p><div class="row small" style="gap:12px;flex-wrap:wrap">${[['site','Сайту'],['host','Хостингу'],['search','В поисковики'],['litnet','Литнету']].map(([k,label])=>`<button type="button" class="link" data-act="pr.followUp" data-id="${esc(f.id)}" data-k="${k}">${label}</button>`).join('')}</div>`:''}
    <h3>Добавить запись</h3>
    <label for="pr-history-type">Событие</label><select id="pr-history-type" name="type" required>${Object.entries(HISTORY_TYPES).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('')}</select>
    <label for="pr-history-channel">Куда / источник</label><select id="pr-history-channel" name="channel" required>${Object.entries(HISTORY_CHANNELS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('')}</select>
    <label for="pr-history-day">Дата фактического события</label><input id="pr-history-day" name="day" type="date" required max="${esc(app().ctx().today)}" value="${esc(app().ctx().today)}">
    <label for="pr-history-note">Результат, подтверждение или краткая заметка</label><textarea id="pr-history-note" name="note" maxlength="1000" rows="4" placeholder="Не добавляйте личные данные, пароли или текст романа"></textarea>`,async fd=>{
      const current=get(d.id);if(!current)return false;
      const event=historyEntry({type:fd.get('type'),channel:fd.get('channel'),day:fd.get('day'),note:fd.get('note')},app().ctx().today);
      if(!event){toast('Проверьте дату, источник и заметку. Для ответа и проверки нужна заметка.');return false;}
      if(historyOf(current).some(e=>JSON.stringify(e)===JSON.stringify(event))){toast('Такая запись уже есть.');return false;}
      try{await app().store.appendPiracyHistory(current.id,event);}catch(e){toast('Не удалось сохранить историю: '+e.message);return false;}
      toast('Запись сохранена. Ничего не отправлено.');app().rerender();
    },{submitText:'Записать в историю'});
  const type=sheet.querySelector('[name=type]'), channel=sheet.querySelector('[name=channel]');
  type.addEventListener('change',()=>{if(type.value==='check')channel.value='page';else if(channel.value==='page')channel.value='site';});
  return false;
};
acts['pr.followUp']=d=>{
  const f=get(d.id);if(!claimAllowed(f)||!historyReview(f)||['gone','skip'].includes(f.status)||!['site','host','search','litnet'].includes(d.k))return false;
  // Explicit choice prepares a draft/form; sending remains a separate step.
  return acts[d.k==='search'?'pr.search':d.k==='litnet'?'pr.litnet':'pr.write']({...d,reviewed:true});
};
acts['pr.mine']=(d)=>{
  const f=get(d.id);if(!f||!publicEvidenceUrl(f.url))return false;
  openSheet('Проверка владельцем',`<p>Проверьте находку и официальную публикацию. Совпадения в поиске недостаточно. Подтверждение здесь не отправляет претензию.</p>
    <label for="pr-kind">Что вы действительно увидели?</label><select id="pr-kind" name="kind" required><option value="">Выберите</option><option value="full">Моя книга целиком</option><option value="paid">Моя платная глава</option></select>
    <label for="pr-ch-date">Дата официального выхода главы, если известна</label><input id="pr-ch-date" name="chapter" type="date">
    <label><input type="checkbox" name="confirmed" required> Я проверила, что это мой текст и выложен без разрешения.</label>`,async fd=>{
    const current=get(d.id);if(!current||!fd.get('confirmed')||!['full','paid'].includes(fd.get('kind'))){toast('Подтвердите результат проверки.');return false;}
    const chapter=String(fd.get('chapter')||'');
    if(chapter&&(!/^\d{4}-\d{2}-\d{2}$/.test(chapter)||!Number.isFinite(Date.parse(chapter))||Date.parse(chapter)>Date.now())){toast('Проверьте дату выхода.');return false;}
    await patch(current,{sure:true,ownerEvidence:{kind:fd.get('kind'),chapterDate:chapter||null,at:new Date().toISOString(),manualOnly:true},why:'Владелица подтвердила нарушение. Претензия не отправлена.'});
    toast('Проверка сохранена. Письмо не отправлено.');
  },{submitText:'Подтвердить проверку'});
  return false;
};


function cuePanel(c,cfg){
  const pilot=activeCue(cfg.publicCue);
  const title=(c.wbooks||[]).find(x=>x.id===pilot?.bookId)?.title||'Книга';
  const all=c.data.w_piracy||[];
  const hits=pilot?all.filter(f=>f.bookId===pilot.bookId&&f.cueSignal?.revision===pilot.revision&&f.cueSignal.review==='needs-review').sort((x,y)=>(y.cueSignal.at||'').localeCompare(x.cueSignal.at||'')):[];
  const previous=pilot?all.filter(f=>f.bookId===pilot.bookId&&f.cueAttemptAt).sort((x,y)=>y.cueAttemptAt.localeCompare(x.cueAttemptAt))[0]:null;
  const last=previous?.cueAttemptAt?`Последняя попытка: ${esc(when(previous.cueAttemptAt))}. `:'';
  const rows=hits.slice(0,6).map(f=>`<div class="item"><b>${esc(f.host||'Адрес')}</b><div class="small muted">В заголовке выдачи есть заданная фраза. Это не доказательство копии. ${esc(when(f.cueSignal.at))}${f.status==='gone'?' · ранее отмечено удаленным':f.status==='skip'?' · было скрыто':''}</div>
    <div class="row small" style="gap:12px;flex-wrap:wrap"><button class="link" data-act="pr.evidence" data-id="${esc(f.id)}">Доказательства</button>
    ${['gone','skip'].includes(f.status)?`<button class="link" data-act="pr.cueReturn" data-id="${esc(f.id)}">Вернуть на проверку</button>`:''}
    <button class="link" data-act="pr.cueSeen" data-id="${esc(f.id)}">Посмотрела</button></div></div>`).join('');
  return `<section style="margin:12px 0"><div class="row between" style="gap:8px;flex-wrap:wrap"><b>Пилот · сигнал по одной книге</b><button class="small-btn" data-act="pr.cueSetup">${pilot?'Настроить':'Включить'}</button></div>
    ${pilot?`<p class="small muted">${esc(title)} · проверяю только заголовки поиска на уже найденных адресах, без загрузки файлов. ${last}${cfg.off?'Автопоиск сейчас выключен.':''}</p><p class="small row" style="gap:12px;flex-wrap:wrap"><button class="small-btn" data-act="pr.cueCheck">Проверить сигнал</button><button class="link" data-act="pr.cueOff">Выключить пилот</button></p>${rows?`<div class="list">${rows}</div>`:''}`:'<p class="small muted">Пока выключен. Можно задать публичную фразу и проверять, появилась ли она на уже найденной странице в выдаче. Подозрительные страницы не открываются, файлы не скачиваются.</p>'}
  </section>`;
}
acts['pr.cueSetup']=()=>{
  const a=app(), c=a.ctx(), cfg=c.settings.piracy||{}, pilot=activeCue(cfg.publicCue);
  const books=(c.wbooks||[]).filter(b=>b.title&&b.status!=='idea'&&!b.archived);
  if(!books.length){toast('Сначала добавьте книгу в Мастерскую.');return false;}
  openSheet('Публичный сигнал · пилот',`<p>Пилот использует один из обычных запросов проверки, когда открыта Мастерская и включен автопоиск. Текст отправляется поисковику. Не указывайте рукопись, закрытый фрагмент или текст платной главы.</p>
    <label for="pr-cue-book">Книга</label><select id="pr-cue-book" name="book" required>${books.map(b=>`<option value="${esc(b.id)}"${b.id===pilot?.bookId?' selected':''}>${esc(b.title)}</option>`).join('')}</select>
    <label for="pr-cue-page">Официальная открытая страница, где видна фраза</label><input id="pr-cue-page" name="page" type="url" required placeholder="https://" value="${esc(pilot?.publicPage||'')}">
    <label for="pr-cue-phrase">Название главы или короткая фраза из открытого отрывка (от трех слов)</label><input id="pr-cue-phrase" name="cue" maxlength="100" required value="${esc(pilot?.cue||'')}">
    <label><input type="checkbox" name="consent" required> Я проверила, что фраза уже видна всем без входа и оплаты. Разрешаю использовать ее в поисковом запросе.</label>
    <p class="small muted">Совпадение будет только сигналом для ручной проверки. Писем и жалоб пилот не отправляет.</p>`,async fd=>{
    const bookId=String(fd.get('book')||'');
    if(!a.ctx().wbooks.some(b=>b.id===bookId&&b.title&&b.status!=='idea'&&!b.archived)){toast('Эта книга больше недоступна.');return false;}
    const next=makeCueConfig({bookId,publicPage:fd.get('page'),cue:fd.get('cue'),consent:fd.get('consent')==='on'});
    if(!next){toast('Нужны публичный HTTPS-адрес, фраза от трех слов без кавычек и ваше подтверждение.');return false;}
    await a.store.saveSettings({piracy:{...(a.ctx().settings.piracy||{}),publicCue:next}});
    toast('Пилот включен. Проверит уже найденные адреса в обычном цикле.');a.rerender();
  },{submitText:'Включить пилот'});
  return false;
};
let cueCheckBusy=false;
acts['pr.cueCheck']=async()=>{
  if(cueCheckBusy||scanState.busy){toast('Поиск уже идет.');return false;}
  const a=app();
  if(!activeCue(a.ctx().settings.piracy?.publicCue))return false;
  cueCheckBusy=true;
  toast('Проверяю один адрес в поисковой выдаче…');
  try{
    const checked=await recheckFromSearch(a,{signalOnly:true});
    toast(checked?'Проверка выдачи завершена.':'Нет адресов этой книги, которые пора перепроверить.');
  }catch{toast('Не получилось проверить выдачу.');}
  finally{cueCheckBusy=false;a.rerender();}
  return false;
};
acts['pr.cueOff']=async()=>{
  const a=app(), cfg=a.ctx().settings.piracy||{};
  await a.store.saveSettings({piracy:{...cfg,publicCue:null}});
  toast('Пилот выключен. Новых запросов с фразой не будет.');
};
acts['pr.cueSeen']=async(d)=>{
  const f=get(d.id),pilot=activeCue(app().ctx().settings.piracy?.publicCue);
  if(!pilot||f?.cueSignal?.revision!==pilot.revision)return false;
  await patch(f,{cueSignal:{...f.cueSignal,review:'seen'}});
};
acts['pr.cueReturn']=async(d)=>{
  const f=get(d.id),pilot=activeCue(app().ctx().settings.piracy?.publicCue);
  if(!pilot||f?.cueSignal?.revision!==pilot.revision||!['gone','skip'].includes(f.status))return false;
  if(!await ask('Вернуть адрес в очередь на проверку? Письмо не отправится.', 'Вернуть'))return false;
  const current=get(d.id);
  if(!current||current.cueSignal?.revision!==pilot.revision||!['gone','skip'].includes(current.status))return false;
  await patch(current,{status:'new',sure:false,ownerEvidence:null,priorOwnerEvidence:current.ownerEvidence||current.priorOwnerEvidence||null,goneMaybe:false,cueSignal:{...current.cueSignal,review:'seen'},why:'Владелица вернула адрес на проверку после сигнала из выдачи.'});
};
