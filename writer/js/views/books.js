import { ic, icx } from '../../../js/icons.js';
import { esc, acts, forms, changes, openSheet, closeSheet, opt, toast, N, uid, ask, fold, tiles } from '../../../js/ui.js';
import { num, fmtDate, plural } from '../../../js/format.js';
import { releaseTiming, launchForecast } from '../../../js/insights.js';
import { loadSite, patchSiteBook, sameTitle, SITE_ADMIN } from '../../../js/sitepub.js';
import { siteState } from './mysite.js';
import { launchChecklist, launchTimeline, launchMode, LAUNCH_STANDARD, LAUNCH_LITNET } from '../launchlist.js';
import { leakParts, partKey } from '../partreads.js';
import { bookIdFor } from '../../../js/calc.js';
import { mailQueue, mailSent } from './mail.js';
import { charsFromDocsJson, recordProgress, written, writtenToday, writtenWeek, pace, forecastDate, charsAt, contestStatus, daysLeft, pubMap, pubState, pubPlatforms, chapterOutDates, plannedPubs, chapterList, bookSchedule, DOW, contestBookIds, contestFit, releaseDate, isAuthorTab, scheduleDates, planBySchedule, writtenChapters, goalStatus, dailyWritten, al, alNum, fromAl, contestVol, manuscriptCounter, writtenMonth } from '../wcalc.js';
import { goalTitle, goalToday, goalOver } from './goals.js';
import { writtenChart } from '../wcharts.js';
export { chapterList };
import { mkSummary, pubFiles } from './marketing.js';
import { promoLinksPanel } from './promolinks.js';
import { blogBookCard } from './blog.js';
import { reviewsCard } from './reviews.js';
import { publisherCard, svcInfo, manuscriptInfo } from './pubfiles.js';
import { bookAiCard } from './bookai.js';
import { ownTasks, bookOfTask, addOwnTask, tdText } from '../../../js/tdtasks.js';
import { isOpen, ideaTitle } from '../ideacalc.js';
import { syncQueue, sameSnapshot } from '../chapter-sync.js';
import { chapterFormatRequests } from '../docedit.js';
import { contestCard } from './plan.js';
import { resizeImage } from '../../../js/img.js';
import { bookSeg } from './legend.js';
import { BOOK_GENRES, bookGenres, bookTags, uniqueWords } from '../bookmeta.js';
import { synText, synTab } from '../synopsis.js';
import * as drive from '../drive.js';
import { recentWriting } from '../editor-resume.js';
import { studioCycles, bookCycle, cycleName, isActiveBook, filteredBooks, chapterNumber, partVolume, studioProgress, chooseFocus } from '../studio-catalog.js';
import { loadArchive } from './archive.js';
import { addDays } from '../../../js/calc.js';
import { finishEvent, removeEvent, chapterEvent, chapterUnset, syncFinish } from '../sync.js';
import { readsCard, readsSub } from './reads.js';

const app = () => window.__app;
export const STATUS = { idea: 'Идея', progress: 'В процессе', done: 'Завершена' };
export const PLATFORMS = ['Литнет', 'Литмаркет', 'Литгород', 'Литрес'];
const zn = (n) => al(n);
// объём книги одинаково везде: «19 глав · 7,5 а.л.»
export const volTxt = (b) => { const p=studioProgress(b), n=p.written; return n ? `${n} ${plural(n, ['глава', 'главы', 'глав'])} · ${al(p.body)}` : al(p.body); };

// Google Диск: подключён — точка-маркер; не подключён или нет папки — нужная кнопка
export const driveReady = (c) => drive.driveConfigured && drive.isConnected() && !!c.settings.wBooksFolder;
export function driveBar(c) {
  if (!drive.driveConfigured) return '<p class="small muted" style="margin:12px 0 0">Google Диск ещё не подключён к приложению — см. Настройки (шестерёнка вверху).</p>';
  if (!drive.isConnected()) return '<div style="margin-top:12px"><button class="primary" data-act="drive.connect">Подключить Google Диск</button></div>';
  if (!c.settings.wBooksFolder) return '<div style="margin-top:12px"><button class="primary" data-act="go" data-to="/settings">Выбрать папку с книгами</button></div>';
  return '';
}
// маленькая точка: синяя — Диск подключён, красная — нет
export const driveDot = (c) => `<span class="ddot ${driveReady(c) ? 'on' : 'off'}" title="${driveReady(c) ? 'Google Диск подключён' : 'Google Диск не подключён'}" aria-label="${driveReady(c) ? 'Google Диск подключён' : 'Google Диск не подключён'}"></span>`;
// для Главной: точка + «обновить» одной аккуратной кнопкой
export function driveChip(c) {
  if (!driveReady(c)) return `<button class="drive-chip" data-act="${drive.isConnected() ? 'go' : 'drive.connect'}" data-to="/settings">${driveDot(c)}Диск</button>`;
  return `<button class="drive-chip" data-act="wbook.refresh" title="Обновить книги с Google Диска">${driveDot(c)}${ic('refresh')}Обновить</button>`;
}

// активные конкурсы книги: метка «Конкурс · N дн.»
const liveContests = (c, b) => c.data.w_contests.filter((x) => contestBookIds(x).includes(b.id) && x.status !== 'done' && !(x.end && x.end < c.today));
const daysTo = (date, today) => Math.round((new Date(date + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000);
// строка о книге: статус с цветной точкой, площадки — тихо, тёмно-серым; конкурс — единственный акцент
function bookMeta(c, b, { full = false } = {}) {
  const st = b.status || 'progress';
  const parts = [`<span class="bm-st bm-${st}"><i></i>${STATUS[st] || STATUS.progress}</span>`, ...(b.platforms || []).map((p) => `<span>${esc(p)}</span>`)];
  const ct = liveContests(c, b).map((x) => { const n = x.end ? daysTo(x.end, c.today) : null; return `<span class="bm-ct"><em>конкурс</em>${full ? ` «${esc(x.name)}»` : ''}${n != null ? ` · ${n === 0 ? 'последний день' : n + ' дн.'}` : ''}</span>`; });
  return `<div class="bmeta">${parts.join('<b>·</b>')}</div>${ct.length ? `<div class="bmeta bmeta-ct">${ct.join('')}</div>` : ''}`;
}
function tile(c, b) {
  const today = writtenToday(b, c.today);
  return `<a href="#" class="cover-tile" data-act="go" data-to="/book/${b.id}">
    <div class="cover">${b.cover ? `<img src="${b.cover}" alt="">` : `<div class="cover-ph"><span>${esc(b.title)}</span></div>`}</div>
    <div class="ct-title">${esc(b.title)}</div>
    ${cycleName(b,c.settings)?`<span class="studio-tile-cycle">${esc(cycleName(b,c.settings))}</span>`: ''}
    ${bookMeta(c, b)}
    <div class="ct-num">${volTxt(b)}${b.status !== 'done' && today ? ` <span class="up">+${alNum(today)}</span>` : ''}</div></a>`;
}

const studioResume = (a,b) => recentWriting(a.store?.user?.uid,[b]);
const editible = b => !!b.fileId && (!b.mimeType || b.mimeType === drive.MIME.doc);
function bookContinue(a,b,{light=false}={}) {
  const x = studioResume(a,b), ch = chapterList(b).filter(t=>!isAuthorTab(t.title)).at(-1);
  const to = x?.to || (editible(b) && ch ? '/ed/'+encodeURIComponent(b.id)+'/'+encodeURIComponent(ch.title) : '/book/'+encodeURIComponent(b.id));
  const text = x || (editible(b)&&ch) ? 'Продолжить писать' : 'Открыть книгу';
  return `<button class="primary studio-resume${light?' studio-inverse':''}" data-act="${x?'ed.resume':'go'}" data-to="${esc(to)}" data-id="${esc(b.id)}" data-chapter="${esc(x?.title||'')}" data-tab="${esc(x?.tabId||'')}">${text}</button>`;
}
function studioMap(a,b,dark=false) {
  const c=a.ctx(), p=studioProgress(b), pm=pubMap(b), pf='Литнет';
  const stateFor=t=>{
    const pub=t?pubState(pm[t.title]?.[pf],c.today):null;
    return pub==='done'?'out':pub==='wait'?'scheduled':t?(partVolume(t)>0?'hastext':'draft'):'future';
  };
  const btn = (t,label,n=0) => {
    const state=stateFor(t);
    const title=t?.title || 'Глава '+n+' · еще нет текста';
    const attrs=t&&editible(b)?`data-act="go" data-to="/ed/${esc(b.id)}/${encodeURIComponent(t.title)}"`:!t&&editible(b)?`data-act="ch.add" data-id="${esc(b.id)}" data-chapter="Глава ${n}"`:`data-act="go" data-to="/book/${esc(b.id)}"`;
    return `<button class="studio-part ${state}${n?'':' extra'}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}><span>${esc(label)}</span><i></i></button>`;
  };
  const pro=p.extras.filter(t=>/^\s*пролог/i.test(t.title)), ep=p.extras.filter(t=>/^\s*эпилог/i.test(t.title));
  if(!p.plan && !p.parts.length) return '<div class="studio-map-empty small muted">Глав пока нет. Укажите план на странице книги.</div>';
  const numbers = p.plan<=120 ? Array.from({length:p.plan},(_,i)=>i+1) : [...new Set([...p.numberMap.keys(),...Array.from({length:20},(_,i)=>i+1)])].sort((a,b)=>a-b);
  // Balance rows for longer books; on narrow screens CSS reflows without any scroller.
  const states=new Set([...pro,...numbers.map(n=>p.numberMap.get(n)),...ep].map(stateFor));
  const count=pro.length+numbers.length+ep.length+(p.plan>120?1:0);
  const cols=Math.max(1,Math.ceil(count/Math.max(1,Math.ceil(count/11))));
  const legends=[
    ['text','Есть текст',states.has('hastext')],
    ['future','В плане',states.has('future')||states.has('draft')],
    ['scheduled','На таймере',states.has('scheduled')],
    ['out','Вышла на Литнете',states.has('out')]
  ];
  return `<div class="studio-map${dark?' dark':''}" style="--studio-cols:${cols}"><div class="studio-track">${pro.map(t=>btn(t,'П')).join('')}${pro.length?'<span class="studio-sep"></span>':''}${numbers.map(n=>btn(p.numberMap.get(n),n,n)).join('')}${p.plan>120?`<span class="small">… ${p.plan}</span>`:''}${ep.length?'<span class="studio-sep"></span>':''}${ep.map(t=>btn(t,'Э')).join('')}</div>
    <div class="studio-key">${legends.filter(([, ,shown])=>!dark||shown).map(([k,label])=>`<span><i class="${k}"></i>${label}</span>`).join('')}${dark&&pro.length?'<span class="studio-key-extra">П — пролог</span>':''}${dark&&ep.length?'<span class="studio-key-extra">Э — эпилог</span>':''}</div></div>`;
}
function focusCard(a,c) {
  const list=c.wbooks.filter(isActiveBook), last=recentWriting(a.store.user?.uid,list);
  const b=chooseFocus(list,a.ui.studioFocus,last?.book?.id);
  if(!b)return '';
  const p=studioProgress(b), x=studioResume(a,b), tail=chapterList(b).filter(t=>!isAuthorTab(t.title)).at(-1);
  const tabs=list.length>1?`<div class="studio-focus-tabs" role="tablist" aria-label="Книги в работе">${list.map(k=>`<button type="button" class="studio-focus-tab${k.id===b.id?' on':''}" data-act="studio.focus" data-id="${esc(k.id)}" role="tab" aria-selected="${k.id===b.id}">${esc(k.title)}</button>`).join('')}</div>`:'';
  return `${tabs}<section class="studio-focus"><div class="studio-focus-copy"><span class="studio-eyebrow">В работе сейчас</span><h2>${esc(b.title)}</h2><p>${esc(x?.title || tail?.title || 'Рукопись')}${!x&&tail?.lead?' · '+esc(tail.lead.slice(0,60)):''}</p><div class="studio-focus-actions">${bookContinue(a,b,{light:true})}${editible(b)&&(x||tail)?`<a class="studio-open" href="#" data-act="go" data-to="/book/${esc(b.id)}">Открыть книгу</a>` : ''}</div></div>
    <div class="studio-focus-progress"><div class="studio-progress-number"><b>${p.written}</b><span>${p.planned?' / '+p.planned:''} глав с текстом</span></div>${studioMap(a,b,true)}</div>
    <a class="studio-focus-cover" href="#" data-act="go" data-to="/book/${esc(b.id)}">${b.cover?`<img src="${esc(b.cover)}" alt="">`:`<div class="cover-ph">${esc(b.title)}</div>`}</a></section>`;
}
function cycleSelector(c,a) {
  const cycle=a.ui.studioCycle||'all';
  const all=studioCycles(c.settings), tabs=[{id:'all',name:'Все книги'},...all,{id:'none',name:'Вне циклов'}];
  return `<div class="studio-shelf"><div class="studio-shelf-tabs" role="tablist" aria-label="Циклы">${tabs.map(t=>`<button type="button" class="studio-shelf-tab${t.id===cycle?' on':''}" role="tab" aria-selected="${t.id===cycle}" data-act="studio.filter" data-cycle="${esc(t.id)}">${esc(t.name)} <small>${t.id==='all'?c.wbooks.length:c.wbooks.filter(b=>(bookCycle(b)||'none')===t.id).length}</small></button>`).join('')}</div><button type="button" class="studio-cycle-manage" data-act="studio.cycles" aria-label="Управление циклами" title="Управление циклами">⋯</button></div>`;
}
function filteredTiles(a,c) {
  const opts={cycle:a.ui.studioCycle||'all',status:a.ui.studioStatus||'all',query:a.ui.studioQuery||''};
  const found=filteredBooks(c.wbooks,opts,c.settings);
  return found.length?`<div class="covers studio-covers">${found.map(b=>tile(c,b)).join('')}</div>`:'<div class="card"><p class="muted">Книги не найдены.</p></div>';
}
export function booksView(a) {
  const c=a.ctx(), st=a.ui.studioStatus||'all';
  return {html:`${focusCard(a,c)}
  ${driveBar(c)}
  <div class="row between studio-library-title"><h2 style="margin:0">Библиотека ${driveDot(c)}</h2><div class="row">${driveChip(c)}<button class="primary" data-act="wbook.new">+ Книга</button></div></div>
  ${cycleSelector(c,a)}
  <div class="studio-filterbar"><div class="studio-status-tabs">${[['all','Все'],['progress','В работе'],['done','Завершенные'],['idea','Идеи']].map(([k,t])=>`<button class="chip${st===k?' on':''}" data-act="studio.status" data-status="${k}">${t}</button>`).join('')}</div><input id="studio-search" value="${esc(a.ui.studioQuery||'')}" placeholder="Найти книгу" aria-label="Найти книгу"></div>
  <div id="studio-library">${filteredTiles(a,c)}</div>
  <details class="card studio-library-stats"><summary>Темп письма</summary><div class="grid3"><div><div class="k small muted">Сегодня написано</div><div class="big">${alNum(c.writtenToday)}</div><div class="small muted">а.л.</div></div><div><div class="k small muted">За 7 дней</div><div class="big">${alNum(c.writtenWeek)}</div><div class="small muted">а.л.</div></div><div><div class="k small muted">В работе</div><div class="big">${c.wbooks.filter(isActiveBook).length}</div></div></div></details>`,
  after:()=>document.getElementById('studio-search')?.addEventListener('input',e=>{a.ui.studioQuery=e.target.value;const el=document.getElementById('studio-library');if(el)el.innerHTML=filteredTiles(a,a.ctx());})};
}
acts['studio.focus']=d=>{app().ui.studioFocus=d.id;};
acts['studio.filter']=d=>{app().ui.studioCycle=d.cycle;};
acts['studio.status']=d=>{app().ui.studioStatus=d.status;};
acts['studio.cycles']=()=>{
  const a=app(), c=a.ctx();
  openSheet('Циклы',`<div class="list">${studioCycles(c.settings).map(x=>`<div class="item row between"><span>${esc(x.name)}</span><span class="small muted">${c.wbooks.filter(b=>bookCycle(b)===x.id).length}</span></div>`).join('')}</div><label>Новый цикл</label><input name="name" maxlength="160" placeholder="Название цикла" required><p class="small muted">Книгу можно отнести к циклу из ее карточки. Существующие книги и документы не меняются.</p>`,async fd=>{const name=String(fd.get('name')||'').trim();if(!name)return false;const list=studioCycles(a.ctx().settings);if(list.some(x=>x.name.toLowerCase()===name.toLowerCase())){toast('Такой цикл уже есть');return false;}await a.store.saveSettings({studioCycles:[...list,{id:'c'+uid(),name}]});toast('Цикл добавлен');},{submitText:'Добавить'});
};
acts['studio.assign']=d=>{
  const a=app(), c=a.ctx(), b=c.wbooksById[d.id];if(!b)return false;
  openSheet('Цикл книги',`<label>В какой цикл входит книга?</label><select name="cycle">${opt('','Вне циклов',bookCycle(b))}${studioCycles(c.settings).map(x=>opt(x.id,x.name,bookCycle(b))).join('')}</select>`,async fd=>{const value=String(fd.get('cycle')||'');if(value&&!studioCycles(a.ctx().settings).some(x=>x.id===value))return false;await a.store.patch('w_books',b.id,{studioCycleId:value});toast('Цикл сохранен');},{submitText:'Сохранить'});
};

// компактная дата «07.10»
// «уже было выложено» до начала учёта — дата условная, событий нет
const PAST = '2000-01-01';
const dm = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '');
const mark = (ok) => (ok ? '<span class="up">✓</span>' : '<span class="muted">—</span>');
function bar(label, share, right, hint = '') {
  const v = Math.max(0, Math.min(1, share || 0));
  return `<div class="wbar"><div class="row between small"><span>${label}</span><span>${right}</span></div><div class="progress"><i style="width:${(v * 100).toFixed(1)}%"></i></div>${hint ? `<div class="small muted">${hint}</div>` : ''}</div>`;
}
const MON_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MON_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const whenTxt = (n) => (n < 0 ? `просрочено на ${-n} дн.` : n === 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${n} дн.`);
export const daysTxt = (days) => (days || []).map(Number).sort().map((x) => DOW[x - 1]).join(', ');
// Прогресс книги: главы (написано / выложено) по примерному плану глав, график выкладки, конкурсы с условием по объёму
export function progressBlock(c, b) {
  const t = c.today, s = bookSchedule(b, t), chs = chapterList(b), parts = [], sp=studioProgress(b);
  const total = s.planCh ? s.planCh + chs.filter(t=>chapterNumber(t.title)==null).length : chs.length;
  if (s.planCh) parts.push(bar('Номерных глав с текстом', sp.written / s.planCh, `${sp.written} из ≈${s.planCh}`, sp.written>=s.planCh ? 'все номерные главы содержат текст' : b.finishBy ? `срок ${fmtDate(b.finishBy)}` : sp.written>=3 && s.finish ? `ориентир ${fmtDate(s.finish)}` : ''));
  else parts.push(`<div class="small">Номерных глав с текстом: <b>${sp.written}</b> <span class="muted">· укажите, сколько примерно глав в книге, — сроки посчитаются сами</span></div>`);
  if (total) parts.push(bar('Выложено частей', s.out / total, `${s.out} из ${s.planCh ? '≈' + total : total}`, [b.publishStart ? `с ${fmtDate(b.publishStart)}` : '', b.pubDays?.length ? `по графику: ${daysTxt(b.pubDays)}` : '', s.until ? `до ${fmtDate(s.until)}${b.publishUntil ? '' : ' — посчитано'}` : ''].filter(Boolean).join(' · ')));
  if (s.next) {
    // следующий свободный день выкладки по графику: какую главу и к какому числу
    const d = s.next.date, n = diffD(d, t), when = `${Number(d.slice(8, 10))} ${MON_GEN[Number(d.slice(5, 7)) - 1]}`;
    const nums = chapterList(b).map((x) => Number((/^\s*глава\s+(\d+)/i.exec(x.title) || [])[1])).filter(Boolean);
    const newCh = nums.length ? `Глава ${Math.max(...nums) + 1}` : 'Новая глава';
    const title = s.next.ch ? `Выложить «${esc(s.next.ch)}»` : `${newCh} — написать к ${when}`;
    const sub = s.next.ch ? `Глава написана — осталось поставить на таймер · ${esc(s.next.pf)}` : esc(s.next.pf);
    parts.push(`<div class="next-line"><span class="nl-date"><b>${Number(d.slice(8, 10))}</b><i>${MON_SHORT[Number(d.slice(5, 7)) - 1]}</i></span>
      <span class="nl-body"><span class="nl-t">${title}</span><span class="nl-s"><span class="nl-when-m">${whenTxt(n).replace(/^./, (ch) => ch.toUpperCase())} · </span>${sub}</span></span><span class="nl-when${n < 0 ? ' late' : n <= 2 ? ' soon' : ''}">${whenTxt(n)}</span></div>`);
  }
  for (const x of liveContests(c, b)) {
    const st = contestStatus(x, b, t);
    const f = contestFit(x, b, t);
    parts.push(`<div class="small">Конкурс «${esc(x.name)}»${st.daysLeft != null ? ` · осталось ${st.daysLeft} дн.` : ''}${x.minChars || x.maxChars || x.newOnly ? ` · <span class="${f.ok ? 'up' : f.out ? 'down' : ''}">${f.text}</span>` : ''}</div>`);
  }
  return `<div class="prog">${parts.join('')}</div>`;
}
const diffD = (a, b) => Math.round((new Date(a + 'T00:00:00Z') - new Date(b + 'T00:00:00Z')) / 86400000);
changes['wb.planCh'] = async (v, el) => {
  const b = app().ctx().wbooksById[el.dataset.id], n = N(v);
  await app().store.patch('w_books', b.id, { planChapters: n && n > 0 ? Math.round(n) : null });
};

function mountBookTaxonomy() {
  const form = document.querySelector('form[data-form="wbook.save"]');
  if (!form) return;
  const first = form.querySelector('#bmGenre1'), second = form.querySelector('#bmGenre2');
  const avoidDuplicate = (changed, other) => {
    if (changed.value && changed.value === other.value) other.value = '';
  };
  first.addEventListener('change', () => avoidDuplicate(first, second));
  second.addEventListener('change', () => avoidDuplicate(second, first));
  const input = form.querySelector('#bookTags'), preview = form.querySelector('#bmTagPreview');
  const count = form.querySelector('#bmTagCount');
  function drawTags() {
    const tags = uniqueWords(input.value, 100);
    count.textContent = tags.length + ' из 20';
    count.classList.toggle('bm-overlimit', tags.length > 20);
    preview.replaceChildren();
    for (const tag of tags) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'bm-edit-tag';
      chip.title = 'Удалить тег';
      const caption = document.createElement('span');
      caption.textContent = tag;
      const cross = document.createElement('span');
      cross.className = 'bm-edit-tag-cross';
      cross.textContent = '×';
      cross.setAttribute('aria-hidden', 'true');
      chip.setAttribute('aria-label', 'Удалить тег ' + tag);
      chip.append(caption, cross);
      chip.addEventListener('click', () => {
        input.value = uniqueWords(input.value, 100).filter(v => v !== tag).join(', ');
        drawTags();
        input.focus();
      });
      preview.append(chip);
    }
  }
  input.addEventListener('input', drawTags);
  drawTags();
}

// Лучший день выкладки — по всем книгам (js/insights.js): совет только при 3+ выходах в день и заметной разнице
let rtCache = { key: '', v: null };
function releaseTip(c) {
  const key = [c.today, (c.data.sales || []).length, (c.data.w_books || []).map((b) => Object.keys(b.pub || {}).length).join(',')].join('|');
  if (rtCache.key !== key) rtCache = { key, v: releaseTiming(c.data, c.settings, c.today) };
  const t = rtCache.v?.tip;
  return t ? `<p class="small" style="margin:10px 0 0">${ic('sparkle')} ${esc(t.text)}</p>` : '';
}
// Сколько может принести книга: по первым 30 и 90 дням продаж прежних книг (js/insights.js launchForecast)
function forecastTip(c, b) {
  if (b.status === 'idea') return '';
  const f = launchForecast(c.data, b, c.today);
  if (!f || f.day > 90) return '';
  const r = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₽';
  return `<p class="small" style="margin:10px 0 0">${ic('ruble')} По ${f.n} прежним книгам: за первые 30 дней продаж книга обычно приносит ≈ <b>${r(f.r30)}</b> роялти, за 90 дней — ≈ <b>${r(f.r90)}</b>${f.best?.title ? ` (лучшая — «${esc(f.best.title)}»: ${r(f.best.r90)})` : ''}.${f.day ? ` Эта — ${r(f.now)} за ${f.day} дн.` : ''}</p>`;
}

export function bookPage(a, id) {
  const c = a.ctx();
  const b = c.wbooksById[id];
  if (!b) return { html: '<div class="card"><p>Книга не найдена.</p><a href="#" data-act="go" data-to="/books">← Все книги</a></div>' };
  if(isActiveBook(b) && a.ui) a.ui.studioFocus=b.id;
  const h = b.history || {};
  const p = pace(h, c.today);
  const contests = c.data.w_contests.filter((x) => contestBookIds(x).includes(b.id)).sort((x, y) => (x.status === 'done') - (y.status === 'done') || (y.end || '').localeCompare(x.end || '') * -1);
  // идеи к книге — только открытые (сделанные — в «Идеях» → «Готово»), самые свежие сверху; на странице книги не больше 8
  const ideas = c.data.w_ideas.filter((x) => x.bookId === b.id && isOpen(x)).sort((x, y) => (y.createdAt || '').localeCompare(x.createdAt || ''));
  const IDEAS_MAX = 8;
  const extra = (b.platforms || []).filter((x) => !PLATFORMS.includes(x)).join(', ');
  const chs = chapterList(b), pm = pubMap(b), pfs = pubPlatforms(b), outN = Object.keys(chapterOutDates(b, c.today)).length;
  const planned = plannedPubs(b, c.today);
  const mk = mkSummary(c, b);
  const cell = (ch, pf) => {
    const v = (pm[ch] || {})[pf], st = pubState(v, c.today);
    const cls = st === 'done' ? 'pill done' : st === 'wait' ? 'pill wait' : 'pill';
    return `<td class="pc"><button class="${cls}" title="${st === 'done' ? (v.past ? 'выложена' : 'выложена ' + dm(v.date)) : st === 'wait' ? 'выйдет ' + dm(v.date) : 'отметить'}" data-act="pub.mark" data-id="${b.id}" data-ch="${esc(ch)}" data-pf="${esc(pf)}">${st === 'done' ? icx('check') : st === 'wait' ? icx('timer') + `<span>${dm(v.date)}</span>` : '<span class="pl-none">—</span>'}</button></td>`;
  };
  // главы — всё содержание книги по порядку, одной таблицей; сверху — короткая сводка
  const chaptersBlock = () => {
    const stOf = (t) => pfs.map((x) => pubState((pm[t.title] || {})[x], c.today));
    const main = chs.filter((t) => !isAuthorTab(t.title)), au = chs.filter((t) => isAuthorTab(t.title));
    const nDone = main.filter((t) => pfs.length > 0 && stOf(t).every((x) => x === 'done')).length, nPlan = main.filter((t) => stOf(t).includes('wait')).length;
    const mark = (ch, pf) => {
      const v = (pm[ch] || {})[pf], st = pubState(v, c.today);
      const tip = `${st === 'done' ? (v.past ? 'выложена' : 'выложена ' + dm(v.date)) : st === 'wait' ? 'выйдет ' + dm(v.date) : 'отметить выкладку'}`;
      return `<td class="pc"><button class="pm" title="${esc(tip)}" data-act="pub.mark" data-id="${b.id}" data-ch="${esc(ch)}" data-pf="${esc(pf)}">${st === 'done' ? icx('check') : st === 'wait' ? icx('timer') + `<span>${dm(v.date)}</span>` : '<span class="pl-none">—</span>'}</button></td>`;
    };
    const rest = main.filter(t=>!stOf(t).some(x=>x==='done'||x==='wait')&&(partVolume(t) == null || partVolume(t)>0)).length, leaks = b.reads ? leakParts(b.reads) : {};
    const row = (t) => `<tr${canEdit ? ` class="ch-row" data-act="go" data-to="/ed/${b.id}/${encodeURIComponent(t.title)}" title="Открыть в редакторе"` : ''}><td><div class="ch-cell"><span class="ch-t">${esc(t.title)}</span>${t.lead ? `<span class="ch-lead">${esc(t.lead)}</span>` : ''}</div>${leaks[partKey(t.title)] ? `<span class="ch-leak" title="На этой главе уходит больше читателей, чем обычно (обычно ${leaks[partKey(t.title)].med} %) — по «Статистике по частям» Литнета">уходят ${Math.round(leaks[partKey(t.title)].drop)} %</span>` : ''}</td>
        <td class="r" title="${partVolume(t) == null ? '' : alNum(partVolume(t)) + ' а.л.'}">${partVolume(t) == null ? '' : grp(partVolume(t))}</td>${pfs.map((x) => mark(t.title, x)).join('')}</tr>`;
    return `<div class="ch-sum">выложено <b>${nDone}</b>${nPlan ? ` · запланировано <b>${nPlan}</b>` : ''}${rest > 0 ? ` · ждут выкладки <b>${rest}</b>` : ''} · ${alNum(studioProgress(b).body)} а.л.</div>
      <div class="scroll"><table class="pub-t pub-t2"><colgroup><col><col class="c-al">${pfs.map(() => '<col class="c-pf">').join('')}</colgroup>
      <tr><th>Глава</th><th class="r" title="знаки с пробелами, как считает Литнет">знаков</th>${pfs.map((x) => `<th class="pc">${esc(x)}</th>`).join('')}</tr>
      ${main.map(row).join('')}
      </table></div>
      ${au.length ? `<div class="ch-author"><div class="scroll"><table class="pub-t pub-t2"><colgroup><col><col class="c-al">${pfs.map(() => '<col class="c-pf">').join('')}</colgroup>${au.map(row).join('')}</table></div></div>` : ''}`;
  };
  const sch = bookSchedule(b, c.today);
  // главы можно открыть в редакторе — для Google Документов
  const canEdit = !!b.fileId && b.mimeType === drive.MIME.doc;
  const resumed = canEdit ? recentWriting(a.store.user?.uid, [b]) : null;
  // цели по книге и данные для графиков
  const bookGoals = c.data.w_goals.filter((g) => !goalOver(c, g) && g.bookId === b.id).map((g) => ({ g, st: goalStatus(g, b, c.today) }));
  const fin = bookGoals.find((x) => x.g.type === 'finish' && x.st.active);
  const daily = bookGoals.find((x) => x.g.type === 'daily' && x.st.active);
  const target = (daily && daily.st.perDay) || null;
  const series = dailyWritten(b, addDays(c.today, -13), c.today, c.today);
  const wch = writtenChapters(b), planCh = Number(fin?.g.chapters || b.planChapters) || null;

  // страница книги: сверху главное (главы, сроки, задачи, цели), остальное — плитками: значок, название и главное состояние;
  // по нажатию раздел раскрывается под плитками (открыт один, какой — запоминается)
  const nIdeas = ideas.length, nRev = (c.data.w_reviews || []).filter((x) => x.bookId === b.id).length;
  const T = (k, title, html, o = {}) => ({ k, title, html, ...o });
  const cLeft = contests.map((x) => contestStatus(x, b, c.today).daysLeft).filter((d) => d != null && d >= 0).sort((x, y) => x - y)[0];
  const posts = blogBookCard(c, b.id), ms = manuscriptInfo(b), syn = svcInfo(b, 'synopsis'), genre = bookGenres(b)[0];
  const launchSite = siteState();
  const LT = (b.status || 'progress') === 'progress' ? launchTimeline({ book: b, site: launchSite, campaigns: c.data.campaigns || [], contests, mailQueue: mailQueue(c.settings), days: c.data.days || [], today: c.today, discountId: bookIdFor(b.title) }) : [];
  const LC = launchChecklist({ book: b, site: launchSite, settings: c.settings, campaigns: c.data.campaigns || [], contests, mailQueue: mailQueue(c.settings), mailSent: mailSent(c.settings), piracy: c.data.w_piracy || [], today: c.today });
  const more = tiles('book', [
    ...((b.status || 'progress') === 'progress' ? [T('launch', 'Запуск', launchCard(c, b, LC, LT), { icon: 'sparkle', sub: launchProgress(LC) })] : []),
    T('contests', 'Конкурсы', bookContests(c, b, contests), { icon: 'plan', sub: contests.length ? `${contests.length} ${plural(contests.length, ['конкурс', 'конкурса', 'конкурсов'])}${cLeft != null ? ` · ${cLeft} дн.` : ''}` : 'отправить на конкурс' }),
    T('ideas', 'Идеи', `  <div class="card"><div class="row between"><h2 style="margin:0">Идеи к книге</h2><button data-act="idea.newFor" data-book="${b.id}">+ Идея</button></div>
    ${ideas.length ? `<div class="list" style="margin-top:6px">${ideas.slice(0, IDEAS_MAX).map((x) => `<a class="item row between" href="#" data-act="idea.open" data-id="${x.id}" data-book="${b.id}"><span>${ic('ideas')} ${esc(ideaTitle(x))}</span><span class="small muted">${(x.comments || []).length ? `${(x.comments || []).length} комм.` : ''}</span></a>`).join('')}</div>
      ${ideas.length > IDEAS_MAX ? `<div style="margin-top:10px"><button data-act="idea.open" data-book="${b.id}">Все идеи к книге (${ideas.length})</button></div>` : ''}` : '<p class="small muted" style="margin:8px 0 0">Идей к этой книге пока нет.</p>'}</div>
`, { icon: 'ideas', sub: nIdeas ? `${nIdeas} ${plural(nIdeas, ['открытая', 'открытые', 'открытых'])}` : 'пока нет' }),
    // «Читатели» = отзывы + прочтения по главам; «Продвижение» = маркетинг + блог (12.11.2026: плиток стало слишком много, её «да»)
    T('reviews', 'Читатели', reviewsCard(c, b) + readsCard(b, c.today), { icon: 'eye', sub: [nRev ? `${nRev} ${plural(nRev, ['отзыв', 'отзыва', 'отзывов'])}` : '', b.reads?.parts?.length ? `прочтения ${readsSub(b)}` : ''].filter(Boolean).join(' · ') || 'отзывы и прочтения' }),
    T('mk', 'Продвижение', `  <div class="card"><h2>Маркетинг</h2>
    ${(b.status || 'progress') === 'progress' ? releaseTip(c) : ''}${forecastTip(c, b)}
    <div class="list">
      <a class="item row between" href="#" data-act="mk.go" data-id="${b.id}" data-tab="texts"><span>Тексты и баннеры<span class="sub">тексты ${mk.texts} из ${mk.textsAll} · картинок ${mk.banners}</span></span><span>${mark(mk.texts === mk.textsAll)}</span></a>
      <a class="item row between" href="#" data-act="mk.go" data-id="${b.id}" data-tab="target"><span>Для таргета<span class="sub">креативов ${mk.creatives} · объявлений ${mk.ads}</span></span><span>${mark(mk.creatives && mk.ads)}</span></a>
    </div>
    ${mk.creatives || mk.ads ? `<div class="row" style="margin-top:10px"><button data-act="mk.targetZip" data-id="${b.id}">Скачать пакет для таргетолога</button></div>` : ''}
    ${(c.data.w_promolinks || []).some(x => x.bookId === b.id && x.status !== 'archived') ? promoLinksPanel(c, { bookId: b.id, compact: true }) : ''}
  </div>
` + posts, { icon: 'marketing', sub: `тексты ${mk.texts} из ${mk.textsAll}` }),
    T('site', 'Сайт', siteCard(b), { icon: 'bear', sub: siteSub(b) }),
    T('pub', 'Издательство', publisherCard(b) + pubFiles(c, b), { icon: 'doc', sub: !ms.ok ? 'нет рукописи' : syn.ok ? 'рукопись и синопсис' : 'нет синопсиса' }),
    T('ai', 'Нейросеть', bookAiCard(c, b), { icon: 'sparkle', sub: b.aiShared ? 'подключена' : 'не подключена' }),
    T('about', 'О книге', `  <div class="card"><h2>О книге</h2>
  <form data-form="wbook.save" data-id="${b.id}">
    <label for="bt" style="margin-top:0">Название</label><input id="bt" name="title" value="${esc(b.title)}" required>
    <label for="bs">Статус</label><select id="bs" name="status">${Object.entries(STATUS).map(([k, v]) => opt(k, v, b.status || 'progress')).join('')}</select>
    <section id="bookTaxonomyEdit" class="book-taxonomy-edit" aria-label="Жанры и теги книги">
      <div class="bm-tax-head"><strong>Жанры и теги</strong><span>Из карточки книги — в «Директ» автоматически</span></div>
      <div class="bm-genre-grid">
        <div class="bm-field"><label for="bmGenre1">Основной жанр</label>
          <select id="bmGenre1" name="genres"><option value="">Выбрать жанр</option>${BOOK_GENRES.map(x=>opt(x,x,bookGenres(b)[0]||'')).join('')}</select></div>
        <div class="bm-field"><label for="bmGenre2">Дополнительный жанр <span class="bm-optional">необязательно</span></label>
          <select id="bmGenre2" name="genres"><option value="">Не выбран</option>${BOOK_GENRES.map(x=>opt(x,x,bookGenres(b)[1]||'')).join('')}</select></div>
      </div>
      <div class="bm-field bm-tag-field">
        <div class="bm-label-row"><label for="bookTags">Теги и тропы</label><span id="bmTagCount" class="bm-optional">0 из 20</span></div>
        <input id="bookTags" name="tags" value="${esc(bookTags(b).join(', '))}" placeholder="одержимый герой, похищение, фиктивный брак" maxlength="1500" autocomplete="off">
        <div id="bmTagPreview" class="bm-tag-preview" aria-live="polite"></div>
        <span class="bm-hint">Разделяйте теги запятыми. Чтобы удалить тег, нажмите на него.</span>
      </div>
      <div class="bm-tax-save-row">
        <button type="submit" class="primary">Сохранить жанры и теги</button>
        <span>Появятся и в «Директе»</span>
      </div>
    </section>
    <label>Где выкладывается</label><div class="checks">${PLATFORMS.map((x) => `<label class="check"><input type="checkbox" name="pf" value="${x}"${(b.platforms || []).includes(x) ? ' checked' : ''}>${x}</label>`).join('')}</div>
    <label for="bx">Другие площадки (через запятую)</label><input id="bx" name="pfx" value="${esc(extra)}">
    <label for="blu">Ссылка на книгу на Литнете</label><input id="blu" name="litnetUrl" type="url" inputmode="url" value="${esc(b.direct?.link || '')}" placeholder="https://litnet.com/ru/book/…">
    <span class="bm-hint">Одна ссылка на всё: сама попадёт в план рекламы Директа, в пакет для таргетолога и на сайт (если там ещё пусто).</span>
    <label for="bss">Старт подписки</label><input id="bss" name="subStart" type="date" value="${esc(b.subStart || '')}">
    <span class="bm-hint">День, когда книга становится платной. Сам встанет на сайте (отсчёт и календарь для читательниц) и в плане рекламы Директа — цель кампании сменится на покупку.</span>
    <div class="f2"><div><label for="bp">Глав в книге, примерно</label><input id="bp" name="planChapters" inputmode="numeric" value="${b.planChapters ?? ''}"></div>
    <div><label for="bi">Книга в приложении доходов</label><select id="bi" name="incomeBookId"><option value="">—</option>${c.incomeBooks.map((x) => opt(x.id, x.title, c.incomeIdOf(b))).join('')}</select></div></div>
    ${b.fileId ? '' : `<label for="bm">Объём сейчас, а.л. (книга без файла)</label><input id="bm" name="manualChars" inputmode="decimal" value="${b.chars != null ? alNum(b.chars) : ''}">`}
    <label for="bl">Ссылка на файл (если без Google Диска)</label><input id="bl" name="link" value="${esc(b.fileId ? '' : b.webViewLink || '')}" ${b.fileId ? 'disabled placeholder="файл с Google Диска подключён"' : ''}>
    <label for="bn">Заметки</label><textarea id="bn" name="note">${esc(b.note || '')}</textarea>
    <div class="row between" style="margin-top:14px"><button class="primary" type="submit">Сохранить</button><button type="button" class="danger" data-act="wbook.del" data-id="${b.id}">Убрать из приложения</button></div>
  </form></div>`, { icon: 'settings', sub: genre || 'жанр не указан' }),
  ], ic);
  const html = `<div class="bk-top"><a class="btn back" href="#" data-act="go" data-to="/books">← Все книги</a>${bookSeg(b, 'book')}</div>
  ${headCard(a, c, b, p)}
  <div class="card"><div class="row between"><h2 style="margin:0">Главы и выкладка</h2><div class="row">${canEdit ? `<button data-act="ch.add" data-id="${b.id}" title="Отдельная вкладка в Google Документе">+ Глава</button>` : ''}<button class="primary" data-act="pub.mark" data-id="${b.id}">Отметить выкладку</button></div></div>
    ${chs.length ? chaptersBlock() : `<p class="small muted" style="margin:8px 0 0">${canEdit ? 'Глав пока нет. Нажмите «+ Глава» — в Google Документе появится новая вкладка.' : 'Глав пока нет. Когда отмечаете выкладку, просто впишите название главы.'}</p>`}
</div>
  <details class="card studio-schedule"><summary>График, сроки и конкурсы</summary>
    <label class="inline-num">Номерных глав в книге, примерно <input type="number" min="1" inputmode="numeric" value="${b.planChapters || ''}" placeholder="—" data-chg="wb.planCh" data-id="${b.id}"></label>
    ${progressBlock(c, b)}
  </details>
  <div class="studio-lower-grid">
  ${bookTasksCard(c, b)}
  <div class="card goals-card"><div class="row between"><h2 style="margin:0">Цели</h2><button class="small-btn" data-act="goal.new" data-book="${b.id}">+ цель</button></div>
    ${bookGoals.length ? `<div class="plist">${bookGoals.map(({ g, st }) => `<a class="pitem tap${st.doneToday ? ' done-today' : ''}" href="#" data-act="goal.edit" data-id="${g.id}">${st.doneToday ? `<span class="pi-ok">${icx('check')}</span>` : '<span class="dot k-goal"></span>'}<span class="pi-body"><span class="pi-t">${esc(goalTitle(c, g))}</span><span class="pi-s">${goalToday(c, g, st)}</span></span></a>`).join('')}</div>` : '<p class="small muted" style="margin:4px 0 0">Например, «по главе в день до 15 октября» — буду напоминать.</p>'}
    ${b.status === 'done' ? '' : `<div class="mini-chart"><div class="row between small muted"><span>Написано за 2 недели</span><b>+${al(series.reduce((a, d) => a + (d.known ? d.value : 0), 0))}</b></div><div class="chart" id="bchart1"></div></div>`}
</div>
  </div>
  <div class="card bk-more">${more}</div>`;
  return { html, after: () => { writtenChart(document.getElementById('bchart1'), { days: series, target, height: 86, mini: true }); mountBookTaxonomy(); } };
}

// ---------- обновление знаков ----------
// 4 — текст версии делится по названиям вкладок; начало месяца и недели записываются в историю книги
export const GAINS_V = 5; // 5 — запасной подсчёт по заголовкам глав, если в старых версиях нет названий вкладок
const COUNT_RULE = 5; // 4 — объём = только рукопись: «Пролог», «Глава …», «Эпилог» (без «От автора», промтов и черновиков); 5 — прирост без промтов
const bookRefreshes = syncQueue(), historyRefreshes = syncQueue(), formatRefreshes = syncQueue();
// Сначала список глав, отдельно оформление и история версий.
export async function refreshOne(a, b, force = false) {
  if (!b?.fileId) return false;
  return bookRefreshes.run(b.id, () => refreshBook(a, a.ctx().wbooksById[b.id] || b, force), { force });
}
async function refreshBook(a, b, force) {
  const c = a.ctx(), uid = a.store.user?.uid;
  const meta = await drive.fileMeta(b.fileId);
  const ruleChanged = (b.countRule || 1) < COUNT_RULE;
  const regain = (b.gainsV || 0) < GAINS_V;
  const same = meta.modifiedTime === b.modifiedTime && !ruleChanged && Array.isArray(b.tabs) && b.tabs.length && (meta.mimeType !== drive.MIME.doc || b.tabs.every(t=>Number.isFinite(t.bodyChars))) &&
    (b.history || {})[c.today] != null && Number.isFinite(Date.parse(b.countedAt)) && Date.now() - Date.parse(b.countedAt) < 120000;
  if (!force && same) return false;
  const doc = meta.mimeType === drive.MIME.doc ? await drive.getChapterDoc(b.fileId) : null;
  const r = doc ? charsFromDocsJson(doc) : await drive.countFile(meta);
  const cur = a.ctx().wbooksById[b.id];
  if (!cur || cur.fileId !== b.fileId || a.store.user?.uid !== uid) throw Error('Книга или аккаунт изменились. Обновите заново.');
  // История прогресса сохраняется отдельно; не сбрасываем ранее записанные даты при повторном чтении глав.
  const history = recordProgress(ruleChanged ? {} : cur.history, c.today, r.total);
  const base = { ...cur, title: cur.title || meta.name, chars: r.total, tabs: r.tabs, modifiedTime: meta.modifiedTime, webViewLink: meta.webViewLink, mimeType: meta.mimeType, countedAt: new Date().toISOString(), history, countRule: COUNT_RULE, ...(r.svc ? { svc: r.svc } : {}), ...(r.svc?.synopsis ? { synopsis: r.svc.synopsis } : {}) };
  await a.store.patch('w_books', b.id, { ...(cur.title ? {} : { title: meta.name }), chars: r.total, tabs: r.tabs, modifiedTime: meta.modifiedTime, webViewLink: meta.webViewLink, mimeType: meta.mimeType, countedAt: base.countedAt, history, countRule: COUNT_RULE, ...(r.svc ? { svc: r.svc } : {}), ...(r.svc?.synopsis ? { synopsis: r.svc.synopsis } : {}) });
  // Возвращаем прежнее автооформление, но уже после записи списка глав.
  // Ревизия защищает от изменений, сделанных автором после чтения.
  if (doc?.revisionId && (force || !/^\/ed\//.test(a.ui?.route || ''))) {
    const format = formatRefreshes.run(b.id, async () => {
      if (a.store.user?.uid !== uid || a.ctx().wbooksById[b.id]?.fileId !== b.fileId) return;
      const reqs = chapterFormatRequests(doc);
      if (reqs.length) await drive.docUpdate(b.fileId, reqs, { revisionId: doc.revisionId });
    }).catch(e => { console.warn('Оформление глав:', e); if (force) toast('Главы загружены, оформление не обновилось: ' + e.message); });
    if (force) await format;
  }
  // Только после сохранения списка глав; отдельная очередь не блокирует следующие чтения.
  if (!historyRefreshes.has(b.id)) historyRefreshes.run(b.id, () => refreshHistory(a, cur, base, meta, r, doc, history, ruleChanged, regain, c, uid)).catch(e => console.warn('История версий:', e));
  return true;
}
async function refreshHistory(a, b, base, meta, r, doc, history, ruleChanged, regain, c, uid) {
  const isCurrent = () => a.store.user?.uid === uid && sameSnapshot(a.ctx().wbooksById[b.id], base);
  // шаг 2: начало дня / недели / месяца и (один раз) история за 2 недели — по версиям документа
  // правило подсчёта поменялось — начало дня/недели/месяца и историю за 2 недели пересчитываем заново по версиям
  let dayStart = !ruleChanged && !regain && b.dayStart && b.dayStart.date === c.today && b.dayStart.v === 2 ? b.dayStart : null;
  let weekStart = !ruleChanged && !regain && b.weekStart && b.weekStart.date === c.today ? b.weekStart : null;
  let monthStart = !ruleChanged && !regain && b.monthStart && b.monthStart.date === c.today ? b.monthStart : null;
  let filled = (!ruleChanged && !regain && !!b.histFilled) || meta.mimeType !== drive.MIME.doc; // Word-файлы не восстанавливаем — это тяжело
  const fill = !filled ? Array.from({ length: 14 }, (_, i) => addDays(c.today, -i)) : [];
  if (!dayStart || !weekStart || !monthStart || fill.length) {
    const wFrom = addDays(c.today, -6), mFrom = c.today.slice(0, 8) + '01';
    let g = {};
    // версия Диска — весь текст Документа подряд; если в нём есть вкладки не из рукописи (промты, каркас,
    // черновики, «От автора»), в каждой версии считаем только строки рукописи (manuscriptCounter)
    const extra = (r.tabs || []).some((x) => x.chars > 0 && (!x.counted || /^\s*от автора/i.test(x.title)));
    let gainsOk = true, gerr = ''; // не вышло (сеть, Google) — в следующий раз попробуем снова, а не застрянем на нуле
    const diag = {};
    try { g = await drive.gainsSince(meta, [...new Set([c.today, wFrom, mFrom, ...fill])], extra ? manuscriptCounter(doc || await drive.getDoc(b.fileId)) : undefined, diag); } catch (e) { console.error(e); g = {}; gainsOk = false; gerr = e.message || String(e); }
    const h2 = { ...history };
    // на конец дня d−1 было «сейчас − прирост с полуночи d»
    for (const d of fill) { const k = addDays(d, -1); if (g[d] != null && h2[k] == null) h2[k] = Math.max(0, r.total - Math.max(0, g[d])); }
    if (fill.some((d) => g[d] != null)) filled = true;
    const prev = Object.keys(b.history || {}).filter((k) => k < c.today).sort().pop();
    if (!dayStart) dayStart = { date: c.today, v: 2, chars: g[c.today] != null ? r.total - Math.max(0, g[c.today]) : (!ruleChanged && prev && prev >= addDays(c.today, -1) ? b.history[prev] : r.total) };
    if (!weekStart) weekStart = { date: c.today, from: wFrom, chars: g[wFrom] != null ? r.total - Math.max(0, g[wFrom]) : null };
    if (!monthStart) monthStart = { date: c.today, from: mFrom, chars: g[mFrom] != null ? r.total - Math.max(0, g[mFrom]) : null };
    // начало месяца и недели — прямо в историю: «за месяц» верно и в дни, когда Диск не открыт
    if (monthStart.chars != null) h2[addDays(mFrom, -1)] = monthStart.chars;
    if (weekStart.chars != null && h2[addDays(wFrom, -1)] == null) h2[addDays(wFrom, -1)] = weekStart.chars;
    if (!isCurrent()) return;
    // «как посчитано»: с какой версией Документа сравнили начало месяца и каким способом
    const gainsDiag = { at: new Date().toISOString(), revs: diag.revs ?? null, first: diag.first || '', month: diag.at?.[mFrom] || null, extra, err: gerr };
    await a.store.patch('w_books', b.id, { history: h2, dayStart, weekStart, monthStart, histFilled: filled, gainsV: gainsOk ? GAINS_V : 0, gainsDiag });
  } else if (isCurrent() && (filled !== !!b.histFilled || regain)) await a.store.patch('w_books', b.id, { histFilled: filled, gainsV: GAINS_V });
}
// идёт ли сейчас обновление книг с Диска (на Главной — «считаю…», второй раз не запускаем)
export const refreshing = { on: false };
export async function refreshAll(a, { quiet = false } = {}) {
  if (refreshing.on) { if (!quiet) toast('Уже считаю — подождите немного'); return; }
  const list = a.ctx().wbooks.filter((b) => b.fileId);
  let n = 0;
  const fails = [];
  refreshing.on = true; if (!quiet) a.rerender();
  try {
    // каждая книга отдельно: ошибка в одной не мешает остальным
    for (const b of list) {
      // Пока открыт редактор или карточка книги, общий фоновый обход уступает ей.
      if (quiet && /^\/(?:ed|blog|book)\//.test(a.ui?.route || '')) break;
      try { if (await refreshOne(a, b)) n++; } catch (e) {
        if (e instanceof drive.NeedAuth) { toast(e.message); return; }
        fails.push(`«${b.title}»: ${e.message}`);
      }
    }
  } finally { refreshing.on = false; if (!quiet && !/^\/(?:ed|blog)\//.test(a.ui?.route || '')) a.rerender(); }
  if (fails.length) toast(`Не обновилось — ${fails.join('; ')}`);
  else if (!quiet) {
    const c = a.ctx(), m = c.wbooks.filter((b) => (b.status || 'progress') === 'progress').reduce((s2, b) => s2 + writtenMonth(b, c.today), 0);
    toast(n ? `Пересчитано · за месяц ${alNum(m)} а.л.` : 'Изменений в файлах нет');
  }
}
// «как посчитано»: откуда «за месяц» — сколько было на начало месяца, по какой версии Документа, каким способом
acts['wbook.how'] = (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id], g = b.gainsDiag || {}, m = g.month, ms = b.monthStart, from = c.today.slice(0, 8) + '01';
  const dt = (iso) => (iso ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '—');
  const row = (k, v) => `<div class="item row between how-row"><span class="muted">${k}</span><b>${v}</b></div>`, zch = (n) => `${Number(n).toLocaleString('ru-RU')} зн.`;
  const wm = writtenMonth(b, c.today);
  openSheet('Как посчитано «за месяц»', `<div class="list">
    ${row('Текст рукописи без заголовков', studioProgress(b).exact ? zch(studioProgress(b).body) : 'уточнится при обновлении с Диска')}
    ${row('Объем по учету версий (с заголовками)', zch(b.chars || 0))}
    ${row('На начало месяца', ms?.chars != null && ms.from === from ? zch(ms.chars) : 'неизвестно')}
    ${row('Написано за месяц', `${zch(wm)} · ${alNum(wm)} а.л.`)}
    ${row('Сравнили с версией Документа', m ? dt(m.rev) : '—')}
    ${row('Способ', m ? m.mode : '—')}
    ${row('Версий у Документа', g.revs != null ? g.revs : '—')}
    ${row('Первая версия', dt(g.first))}
    ${row('Пересчитано', dt(g.at))}</div>
    ${g.err ? `<p class="small down">Не получилось прочитать версии: ${esc(g.err)}</p>` : ''}
    <p class="small muted">«За месяц» = сколько знаков рукописи (Пролог, Главы, Эпилог) сейчас минус сколько было в последней версии Документа до 1-го числа. Версии берутся из истории Google Документа.</p>`, null);
  return false;
};
acts['wbook.refresh'] = async () => { try { await drive.ensureToken(); } catch (e) { toast(e.message); return; } if (!refreshing.on) toast('Обновляю список глав; история считается отдельно'); await refreshAll(app()); loadArchive(true); app().rerender(); }; // заодно проверить архив — доступ к Диску уже свежий
acts['wbook.refreshOne'] = async (d) => { try { await drive.ensureToken(); toast('Обновляю…'); await refreshOne(app(), app().ctx().wbooksById[d.id], true); toast('Главы обновлены. История прогресса считается отдельно.'); } catch (e) { toast('Не получилось: ' + e.message); } };
acts['drive.connect'] = async () => {
  try { await drive.connect(); toast('Google Диск подключён'); refreshAll(app(), { quiet: true }); } catch (e) { toast(e.message); }
};

// ---------- добавление книги ----------
acts['wbook.new'] = () => {
  const c = app().ctx();
  const ready = drive.isConnected() && c.settings.wBooksFolder;
  openSheet('Новая книга', `
    ${ready ? '<button type="button" class="primary wide" data-act="wbook.pick">Выбрать файл на Google Диске</button>' : `<p class="small muted">${drive.isConnected() ? 'Сначала выберите папку с книгами в Настройках (шестерёнка вверху).' : 'Подключите Google Диск, чтобы выбирать файлы книг.'}</p>`}
    <h3>Или создать новую книгу</h3>
    <label for="nb">Название</label><input id="nb" name="title"><label>Цикл</label><select name="studioCycleId">${opt('','Вне циклов','')}${studioCycles(c.settings).map(x=>opt(x.id,x.name,app().ui.studioCycle)).join('')}</select>
    <label class="check"><input type="checkbox" name="mkdoc" ${ready ? 'checked' : 'disabled'}>Создать Google Документ в папке с книгами</label>`, async (fd) => {
    const title = (fd.get('title') || '').trim();
    if (!title) { toast('Впишите название'); return false; }
    let file = null;
    if (fd.get('mkdoc')) { try { file = await drive.createDoc(title, c.settings.wBooksFolder); } catch (e) { toast(e.message); return false; } }
    const id = 'w' + uid();
    await app().store.put('w_books', { id, title, studioCycleId:String(fd.get('studioCycleId')||''), status: 'progress', platforms: ['Литнет'], chars: 0, history: { [c.today]: 0 }, fileId: file?.id || '', webViewLink: file?.webViewLink || '', mimeType: file?.mimeType || '', modifiedTime: file?.modifiedTime || '', createdAt: new Date().toISOString() });
    toast('Книга добавлена');
    app().go('/book/' + id);
  }, { submitText: 'Создать' });
};
let picked = [];
function pickSheet(title = 'Файлы в папке с книгами') {
  openSheet(title, `${picked.length ? `<p class="small muted">Нажмите «Добавить» у файлов-книг. Остальные файлы (синопсисы, черновики) просто пропустите.</p><div class="list">${picked.map((f, i) => `<div class="item row between pick"><span><b>${esc(f.name)}</b><br><span class="small muted">${f.mimeType === drive.MIME.docx ? 'Word' : 'Google Документ'}${f.path ? ' · ' + esc(f.path) : ''}</span></span><button type="button" data-act="wbook.addFile" data-i="${i}">Добавить</button></div>`).join('')}</div>` : '<p>Новых документов не нашлось.</p>'}
    <h3>Нет нужной книги?</h3>
    <p class="small muted">Если файл лежит в другой папке или им поделились с вами — найдите его по названию на всём Диске.</p>
    <div class="row"><input id="ws" placeholder="часть названия" style="flex:1" aria-label="Название книги"><button type="button" data-act="wbook.search">Найти</button></div>`, null);
}
acts['wbook.search'] = async () => {
  const qv = (document.getElementById('ws')?.value || '').trim();
  if (!qv) { toast('Впишите часть названия'); return; }
  try { await drive.ensureToken(); } catch (e) { toast(e.message); return; }
  try {
    const have = new Set(app().ctx().wbooks.map((b) => b.fileId));
    picked = (await drive.searchDocs(qv)).filter((f) => !have.has(f.id));
    pickSheet(`Найдено по «${qv}»`);
  } catch (e) { toast(e.message); }
};
acts['wbook.pick'] = async () => {
  const c = app().ctx();
  try { await drive.ensureToken(); } catch (e) { toast(e.message); return; }
  closeSheet(); toast('Загружаю список файлов…');
  try {
    const have = new Set(c.wbooks.map((b) => b.fileId));
    picked = (await drive.listDocsTree(c.settings.wBooksFolder)).filter((f) => !have.has(f.id));
    pickSheet();
  } catch (e) { toast(e.message); }
};
acts['wbook.addFile'] = async (d) => {
  const f = picked[Number(d.i)];
  if (!f) return;
  const id = 'w' + uid();
  const b = { id, title: f.name.replace(/\.docx$/i, ''), fileId: f.id, mimeType: f.mimeType, webViewLink: f.webViewLink, modifiedTime: '', status: 'progress', platforms: ['Литнет'], chars: 0, history: {}, createdAt: new Date().toISOString() };
  await app().store.put('w_books', b);
  picked.splice(Number(d.i), 1); pickSheet();
  toast('Загружаю книгу…');
  try { await refreshOne(app(), b, true); toast(`«${b.title}» добавлена`); } catch (e) { toast(`«${b.title}» добавлена, но не загрузилась: ${e.message}. Нажмите «Обновить с Диска» на странице книги.`); }
};

// ---------- карточка книги ----------
// на сайте у книги ещё нет ссылки на Литнет — ставим ту же (вход владелицы); если уже есть своя — не трогаем
async function siteLitnet(title, url) {
  try {
    const site = await loadSite();
    const sb = site?.books?.find((x) => sameTitle(x.title, title));
    if (!sb || sb.litnet) return;
    const u = app().store.auth?.currentUser;
    await patchSiteBook(title, { litnet: url }, u ? await u.getIdToken() : '');
    toast('Ссылка на Литнет поставлена и на сайте');
  } catch { /* сайт недоступен — ссылку можно вписать в админке */ }
}
forms['wbook.save'] = async (fd, f) => {
  const c = app().ctx(), b = c.wbooksById[f.dataset.id];
  const platforms = [...fd.getAll('pf'), ...String(fd.get('pfx') || '').split(',').map((x) => x.trim()).filter(Boolean)];
  const genres = fd.getAll('genres').filter(Boolean);
  if (genres.length > 2 || new Set(genres).size !== genres.length) { toast('Выберите два разных жанра или оставьте один'); return false; }
  const tags = uniqueWords(fd.get('tags') || '', 100);
  if (tags.length > 20) { toast('Можно сохранить не больше 20 тегов'); return false; }
  const patch = { title: fd.get('title').trim(), status: fd.get('status'), platforms, genres, tags, planChapters: N(fd.get('planChapters')) || null, incomeBookId: fd.get('incomeBookId') || '', note: fd.get('note') || '' };
  if (!b.fileId) {
    patch.webViewLink = (fd.get('link') || '').trim();
    const m = fromAl(fd.get('manualChars'));
    if (m != null && !Number.isNaN(m)) { patch.chars = m; patch.history = recordProgress(b.history, c.today, m); }
  }
  if (patch.status === 'done' && b.status !== 'done') { patch.finishedAt = b.finishedAt || c.today; await syncFinish(c, { ...b, ...patch }); }
  if (patch.status !== 'done' && b.status === 'done') { patch.finishedAt = ''; await removeEvent(`w:${b.id}:finish`); }
  // ссылка на книгу на Литнете — та же, что «Для таргетолога» в Маркетинге (w_books.direct.link): её берут Директ и пакет таргетологу
  const lu = String(fd.get('litnetUrl') ?? b.direct?.link ?? '').trim();
  if (lu && !/^https:\/\/(www\.)?litnet\.com\//.test(lu)) { toast('Нужна ссылка на книгу на Литнете: https://litnet.com/…'); return false; }
  if (lu !== (b.direct?.link || '')) patch.direct = { ...(b.direct || { ads: [] }), link: lu };
  const ss = String(fd.get('subStart') ?? b.subStart ?? '').trim();
  if (ss !== (b.subStart || '')) patch.subStart = ss;
  await app().store.patch('w_books', b.id, patch);
  if (lu && patch.direct) siteLitnet(b.title, lu);
  // старт подписки — на сайт (оттуда его берёт и план запуска Директа); нет книги на сайте — останется в Мастерской
  if ('subStart' in patch) (async () => { try { const u = app().store.auth?.currentUser; await patchSiteBook(b.title, { startDate: ss }, u ? await u.getIdToken() : ''); } catch { /* книги на сайте ещё нет */ } })();
  toast(patch.status === 'done' && b.status !== 'done' ? `Сохранено — в «Доходах» книга завершится ${(releaseDate({ ...b, ...patch }) || c.today) > c.today ? 'в день выхода последней главы' : 'сегодня'}` : 'Книга, жанры и теги сохранены');
};
// ---------- выкладка глав: «выложила» / «запланировала» (отложенная) / «снять» — по главам и площадкам ----------
acts['pub.mark'] = (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id];
  const pm = pubMap(b), pfs = pubPlatforms(b), chs = chapterList(b);
  const firstFree = chs.find((t) => !pubState((pm[t.title] || {})[pfs[0]], c.today));
  const pre = new Set(d.ch ? [d.ch] : firstFree ? [firstFree.title] : []);
  const cur = d.ch && d.pf ? (pm[d.ch] || {})[d.pf] : null, curSt = pubState(cur, c.today);
  const hasSch = !!(b.publishStart && (b.pubDays || []).length);
  const defMode = d.mode || (curSt === 'wait' ? 'plan' : 'done');
  // первый день графика после сегодняшнего — дата по умолчанию для отложенной
  const nextSlot = () => (hasSch ? scheduleDates(b.publishStart, b.pubDays, addDays(c.today, 1), 1)[0] : null) || addDays(c.today, 1);
  const pickList = (fd) => { const firstN = N(fd.get('firstN')); return [...(firstN > 0 ? chs.slice(0, firstN).map((t) => t.title) : fd.getAll('ch')), ...String(fd.get('chx') || '').split(',').map((x) => x.trim()).filter(Boolean)]; };
  const stOf = (t) => pfs.map((x) => { const st = pubState((pm[t] || {})[x], c.today); return st ? `${x} ${st === 'done' ? '✓' : icx('timer') + ' ' + dm(pm[t][x].date)}` : ''; }).filter(Boolean).join(' · ');
  openSheet(`Выкладка — ${b.title}`, `
    ${chs.length ? `<label style="margin-top:0">Главы</label><div class="pick-list">${chs.map((t) => `<label class="check"><input type="checkbox" name="ch" value="${esc(t.title)}"${pre.has(t.title) ? ' checked' : ''}><span>${esc(t.title)}${stOf(t.title) ? ` <span class="small muted">· ${stOf(t.title)}</span>` : ''}</span></label>`).join('')}</div>` : ''}
    ${chs.length > 3 ? `<label for="pfn">Или первые N глав по порядку</label><input id="pfn" name="firstN" inputmode="numeric" placeholder="например, 12 — пролог и 11 глав">` : ''}
    <label for="pcx">${chs.length ? 'Или другая глава' : 'Глава'}</label><input id="pcx" name="chx" placeholder="например, Глава 25">
    <label>Площадки</label><div class="checks">${pfs.map((x) => `<label class="check"><input type="checkbox" name="pf" value="${esc(x)}"${(d.pf ? d.pf === x : x === pfs[0]) ? ' checked' : ''}>${esc(x)}</label>`).join('')}</div>
    <div class="f2 f2-top"><div><label for="pmd">Что сделала</label><select id="pmd" name="mode">${opt('done', 'Выложила', defMode)}${opt('plan', 'Запланировала', defMode)}${opt('past', 'Выложено раньше', '')}${opt('clear', 'Снять отметку', '')}</select></div>
    <div><label for="pdt">Дата</label><input id="pdt" type="date" name="date" value="${cur?.date || d.date || (defMode === 'plan' ? nextSlot() : c.today)}"></div></div>
    <div class="small muted f2-note" data-autodate hidden>Дата — по графику выкладки, можно поменять.</div>
    ${hasSch ? `<div data-sch hidden><label class="check"><input type="checkbox" name="bySch" checked>По графику (${daysTxt(b.pubDays)}): каждой главе — свой день, начиная с даты</label><div class="small muted" data-preview></div></div>` : ''}
    <div class="hint">Отложенная публикация: до указанной даты глава отмечена ${icx('timer')}, а в этот день сама станет выложенной. Событие «Выкладка главы» сразу ставится на эту дату в «Доходах». «Выложено раньше» — для глав, что вышли до начала учёта: они отметятся выложенными, но событий в «Доходах» не будет, дата не нужна.</div>`, async (fd) => {
    const list = pickList(fd);
    const plats = fd.getAll('pf'), mode = fd.get('mode'), date = fd.get('date') || c.today;
    if (!list.length) { toast('Выберите главу'); return false; }
    if (!plats.length) { toast('Выберите площадку'); return false; }
    if (mode === 'plan' && date <= c.today) { toast('Для отложенной публикации выберите дату позже сегодняшней'); return false; }
    // по графику: у каждой главы своя дата (для каждой площадки — свои свободные дни)
    const bySch = mode === 'plan' && hasSch && fd.get('bySch') && list.length > 1;
    const dateOf = {};
    for (const x of plats) {
      const plan = bySch ? planBySchedule(b, list, date, x) : null;
      if (bySch && !plan) { toast('Не хватило дней графика — проверьте даты в «Сроках»'); return false; }
      dateOf[x] = Object.fromEntries(list.map((ch) => [ch, plan ? plan.find((p) => p.ch === ch).date : date]));
    }
    const next = pubMap(b);
    for (const ch of list) {
      next[ch] = { ...(next[ch] || {}) };
      for (const x of plats) {
        if (mode === 'clear') { delete next[ch][x]; await chapterUnset(b, ch, x); continue; }
        if (mode === 'past') { next[ch][x] = { date: PAST, past: true }; await chapterUnset(b, ch, x); continue; }
        const dt = dateOf[x][ch];
        // at — когда отметила (для цели «по главе в день»)
        // уже отмеченная глава (вышла с таймера, отмечена на другой площадке, поправлена дата) — день первой отметки не меняется
        const at0 = Object.values(pm[ch] || {}).map((v) => v?.at).filter(Boolean).sort()[0] || c.today;
        next[ch][x] = mode === 'plan' ? { date: dt, planned: true, at: at0 } : { date: dt, at: at0 };
        await chapterEvent(c, b, ch, dt, x);
      }
      if (!Object.keys(next[ch]).length) delete next[ch];
    }
    await app().store.patch('w_books', b.id, { pub: next, published: null });
    await syncFinish(c, { ...b, pub: next, published: null }); // дописанная книга завершается в «Доходах» с последней главой
    const n = list.length, dts = Object.values(dateOf[plats[0]] || {}).sort();
    toast(mode === 'past' ? `Отмечено выложенными: ${n} — без событий в «Доходах»` : mode === 'clear' ? 'Отметка снята' : mode === 'plan' ? (bySch ? `Запланировано ${n} ${plural(n, ['глава', 'главы', 'глав'])} по графику: ${dm(dts[0])} – ${dm(dts[dts.length - 1])}` : `Запланировано на ${dm(date)} — в «Доходах» тоже`) : `${n > 1 ? 'Главы отмечены' : 'Глава отмечена'} — и в «Доходах» тоже`);
  }, { submitText: 'Сохранить' });
  // живая подсказка: какая глава в какой день выйдет; при выборе «Запланировала» — дата = ближайший день графика
  const form = document.querySelector('dialog[open] form');
  if (!form) return;
  // дата для отложенной: сама подбирается по графику — ближайший свободный день для выбранных глав;
  // если вписать дату руками, больше не трогаем
  let dateTouched = !!(cur?.date || d.date);
  const autoDate = (fd) => {
    if (!hasSch) return nextSlot();
    const list = pickList(fd), pf = fd.getAll('pf')[0] || pfs[0];
    const plan = list.length ? planBySchedule(b, list, addDays(c.today, 1), pf) : null;
    return plan && plan.length ? plan[0].date : nextSlot();
  };
  const upd = (e) => {
    const fd = new FormData(form), mode = fd.get('mode'), box = form.querySelector('[data-sch]');
    if (e?.target?.name === 'date') dateTouched = true;
    if (e?.target?.name === 'mode' && mode !== 'plan' && !dateTouched) form.elements.date.value = c.today;
    if (mode === 'plan' && (!dateTouched || (form.elements.date.value || '') <= c.today)) {
      form.elements.date.value = autoDate(fd);
      const h = form.querySelector('[data-autodate]'); if (h) h.hidden = !hasSch;
    } else { const h = form.querySelector('[data-autodate]'); if (h) h.hidden = true; }
    if (!box) return;
    const list = pickList(fd), on = mode === 'plan' && list.length > 1;
    box.hidden = !on;
    if (!on) return;
    const plan = fd.get('bySch') ? planBySchedule(b, list, fd.get('date') || nextSlot(), (fd.getAll('pf')[0]) || pfs[0]) : null;
    box.querySelector('[data-preview]').textContent = plan ? plan.map((p) => `${p.ch} — ${dm(p.date)}`).join(' · ') : fd.get('bySch') ? '' : `все на ${dm(fd.get('date'))}`;
  };
  form.addEventListener('change', upd); form.addEventListener('input', upd); upd();
};
changes['wbook.cover'] = async (v, el) => {
  const file = el.files[0]; el.value = '';
  if (!file) return;
  const c = app().ctx(), b = c.wbooksById[el.dataset.id];
  try {
    const cover = await resizeImage(file, 480);
    await app().store.patch('w_books', b.id, { cover });
    toast('Обложка загружена');
    // заодно кладём в галерею маркетинга, оригинал — на Диск, если подключён
    const { saveMedia } = await import('./marketing.js');
    await saveMedia(file, { type: 'cover', bookId: b.id, thumb: await resizeImage(file, 600) });
  } catch (e) { toast(e.message); }
};
acts['wbook.del'] = async (d) => {
  if (!(await ask('Убрать книгу из приложения? Файл на Google Диске останется.', 'Убрать'))) return;
  await app().store.remove('w_books', d.id);
  app().go('/books');
};
export { daysLeft };

// ---------- шапка книги: обложка, главное в цифрах, аннотация и синопсис под рукой ----------
function headCard(a, c, b, p) {
  const sp=studioProgress(b), n = sp.written, done = b.status === 'done';
  const tile = (k, v, sub, cls = '') => `<div class="bh-tile"><span class="bh-k">${k}</span><b class="${cls}">${v}</b><span class="bh-sub">${sub}</span></div>`;
  const pf='Литнет', out=Object.entries(pubMap(b)).filter(([title,x])=>!isAuthorTab(title)&&pubState(x[pf],c.today)==='done').length;
  const tiles = [tile('Объем рукописи', sp.body==null?'—':grp(sp.body), sp.body==null?'нет данных':alNum(sp.body)+' а.л.'+(sp.exact?'':' · последний подсчет')), tile('Выложено', String(out), 'частей на Литнете')];
  const icb = (act, k, icon, title) => `<button class="ed-ic" data-act="${act}" data-id="${b.id}" data-k="${k}" title="${title}" aria-label="${title}">${ic(icon)}</button>`;
  const ann = (b.svc?.annotation ?? '') || (b.promo || {}).annotation || '', syn = synText(b);
  const genres = bookGenres(b), tags = bookTags(b);
  const genreHtml = genres.length ? genres.map(x => `<span class="bh-tax-chip bh-tax-genre">${esc(x)}</span>`).join('') : '<span class="bh-tax-empty">Не указаны</span>';
  const tagsHtml = tags.length ? tags.map(x => `<span class="bh-tax-chip bh-tax-tag">${esc(x)}</span>`).join('') : '<span class="bh-tax-empty">Не указаны</span>';
  const taxonomy = `<div class="bh-taxonomy" aria-label="Жанры и теги книги">
    <div class="bh-tax-lines">
      <div class="bh-tax-row"><span class="bh-tax-label">Жанры</span><div class="bh-tax-values">${genreHtml}</div></div>
      <div class="bh-tax-row"><span class="bh-tax-label">Теги</span><div class="bh-tax-values">${tagsHtml}</div></div>
    </div>
    <button class="bh-tax-edit" type="button" data-act="wbook.editMeta" data-id="${esc(b.id)}" aria-label="Изменить жанры и теги" title="Изменить жанры и теги">${ic('pen')}</button>
  </div>`;
  const ai = svcInfo(b, 'annotation'), si = svcInfo(b, 'synopsis');
  const paras = (t) => esc(t).split('\n').map((x) => `<p>${x}</p>`).join('');
  const long = ann.length > 320 || ann.split('\n').length > 3;
  const annBlock = ann
    ? `<div class="bh-text"><div class="bh-h"><b>Аннотация</b><span class="bh-ics">${icb('svc.view', 'annotation', 'eye', 'Посмотреть')}${icb('svc.copy', 'annotation', 'copy', 'Скопировать')}${icb('svc.docx', 'annotation', 'download', 'Скачать Word')}</span></div>
      ${long ? `<div class="bh-ann bh-tog" data-act="bh.more" title="Нажмите, чтобы развернуть или свернуть">${paras(ann)}</div>` : `<div class="bh-ann open">${paras(ann)}</div>`}</div>`
    : `<div class="bh-text"><div class="bh-h"><b>Аннотация</b></div><p class="small muted" style="margin:2px 0 0">${ai.ok ? 'Нажмите «Обновить», чтобы подтянуть текст из Документа.' : b.fileId ? 'Добавьте в Google Документ вкладку «Аннотация» — текст появится здесь.' : 'Пока нет.'}</p></div>`;
  const synBlock = `<div class="bh-text"><div class="bh-h"><b>Синопсис</b><span class="muted small">${syn ? `${grp(syn.length)} зн.` : synTab(b) ? `вкладка «${esc(synTab(b).title)}» в Документе пустая` : b.fileId ? 'нет вкладки «Синопсис»' : 'пока нет'}</span>
      <span class="bh-ics"><button class="ed-ic" data-act="syn.edit" data-id="${b.id}" data-back="/book/${b.id}" title="${syn ? 'Изменить синопсис' : 'Написать синопсис'}" aria-label="${syn ? 'Изменить синопсис' : 'Написать синопсис'}">${ic('pen')}</button>${syn ? `${icb('svc.view', 'synopsis', 'eye', 'Прочитать')}${icb('svc.copy', 'synopsis', 'copy', 'Скопировать')}${icb('svc.docx', 'synopsis', 'download', 'Скачать Word')}` : ''}</span></div>
</div>`;
  return `<div class="card book-head2 studio-book-head">
    <label class="bh-cover" title="${b.cover ? 'Сменить обложку' : 'Загрузить обложку'}">${b.cover ? `<img src="${b.cover}" alt="">` : `<div class="cover-ph"><span>${esc(b.title)}</span></div>`}<span class="bh-cover-edit">${b.cover ? 'Сменить' : 'Загрузить обложку'}</span><input type="file" accept="image/*" data-chg="wbook.cover" data-id="${b.id}" hidden></label>
    <div class="bh-main">
      <div class="bh-top"><div class="bh-title"><button class="link studio-cycle-link" data-act="studio.assign" data-id="${esc(b.id)}">${esc(cycleName(b,c.settings)||'Вне циклов')} ▾</button><h2>${esc(b.title)}</h2>${bookMeta(c, b, { full: true })}</div>
        <div class="bh-acts">${!done&&editible(b)?bookContinue(a,b):''}${b.webViewLink ? `<a class="btn small-btn" href="${esc(b.webViewLink)}" target="_blank" rel="noopener" title="Открыть в Google Документах">${ic('doc')} Документ</a>` : ''}${b.fileId ? `<button class="ed-ic" data-act="wbook.refreshOne" data-id="${b.id}" title="Обновить с Диска" aria-label="Обновить с Диска">${ic('refresh')}</button>` : ''}</div></div>
      <div class="bh-tiles">${tiles.join('')}</div>${!done && b.fileId ? `<button class="link bh-how" data-act="wbook.how" data-id="${b.id}">как посчитано</button>` : ''}
      ${taxonomy}<details class="studio-book-extra"><summary>Аннотация и синопсис</summary><div class="bh-texts">${annBlock}${synBlock}</div></details>
      <div class="bh-foot">${b.fileId ? `<span data-drive-sync-status>${drive.hasFreshToken() ? '' : 'Доступ Google истёк · нажмите ↻ · '}</span>` : ''}${b.modifiedTime ? `правка файла ${fmtDate(b.modifiedTime.slice(0, 10))}` : ''}${b.countedAt ? ` · обновлено ${fmtDate(b.countedAt.slice(0, 10)) === fmtDate(c.today) ? 'сегодня' : fmtDate(b.countedAt.slice(0, 10))} в ${b.countedAt.slice(11, 16)}` : ''}</div>
    </div>
    <div class="studio-map-area"><div class="row between"><div><h2>Карта рукописи</h2><span class="small muted">${sp.written}${sp.planned?' из '+sp.planned:''} номерных глав с текстом${sp.extras.some(t=>/^\s*пролог/i.test(t.title))?' · пролог отдельно':''}</span></div><button class="small-btn" data-act="wb.dates" data-id="${esc(b.id)}">План и сроки</button></div>${studioMap(a,b)}${!sp.exact && b.fileId?'<span class="small muted">Объем будет уточнен при следующем обновлении с Диска.</span>':''}</div>
  </div>`;
}
const grp = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
acts['bh.more'] = (d, el) => { if (!String(window.getSelection() || '')) el.classList.toggle('open'); return false; };
acts['wbook.editMeta'] = () => {
  const section = document.getElementById('bookTaxonomyEdit');
  if (!section) return false;
  section.closest('details')?.setAttribute('open','');
  section.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // Переносим фокус на выбор жанра, сохраняя плавную прокрутку.
  section.querySelector('select')?.focus({ preventScroll: true });
  return false;
};
 // выделяла текст — не сворачиваем

// задачи по книге из Todoist: проект «Книги», раздел с названием книги
function bookTasksCard(c, b) {
  if (!c.settings.todoistToken) return '';
  const list = ownTasks(c.settings).filter((x) => bookOfTask(x, [b])).sort((x, y) => (x.d || '9999').localeCompare(y.d || '9999'));
  const sec = String(b.title).split(/[.!?:]/)[0].trim();
  return `<div class="card td-card"><div class="row between"><h2 style="margin:0">Задачи</h2><button class="small-btn" data-act="td.addBook" data-id="${b.id}">+ задача</button></div>
    ${list.length ? `<div class="plist">${list.map((x) => `<div class="pitem"><a href="#" class="pi-open tap" data-act="td.open" data-id="${x.id}"><span class="pi-body"><span class="pi-t">${esc(tdText(x.t))}</span>${x.d ? `<span class="pi-s${x.d < c.today ? ' down' : ''}">${x.d < c.today ? 'просрочено · ' : ''}${fmtDate(x.d)}</span>` : ''}</span></a><span class="pi-btns"><button class="td-ok" data-act="td.close" data-id="${x.id}" title="Сделано — закроется и в Todoist" aria-label="Сделано">${icx('check')}</button></span></div>`).join('')}</div>`
      : `<p class="small muted" style="margin:6px 0 0">Задач по книге нет. Добавляйте здесь или в Todoist (проект «Книги» → раздел «${esc(sec)}») — они видны и там, и тут, и в Планере в свой день.</p>`}</div>`;
}

acts['td.addBook'] = (d) => {
  const c = app().ctx(), b = c.wbooksById[d.id], sec = String(b.title).split(/[.!?:]/)[0].trim();
  openSheet('Задача по книге', `<label for="tdc" style="margin-top:0">Что сделать</label><input id="tdc" name="t" required autocomplete="off" placeholder="например: перечитать главы 10–12">
    <label for="tdd">Когда (необязательно)</label><input id="tdd" type="date" name="d">
    <p class="small muted" style="margin:8px 0 0">Появится и в Todoist — проект «Книги», раздел «${esc(sec)}».</p>`, async (fd) => {
    const content = String(fd.get('t') || '').trim(); if (!content) return false;
    // окно закрывается сразу, задача уходит в Todoist в фоне — ждать ответа не нужно
    closeSheet();
    try {
      const x = await addOwnTask(c.settings, { project: 'Книги', section: sec, content, date: fd.get('d') || '' });
      const td = app().ctx().settings.todoist || {};
      await app().store.saveSettings({ todoist: { ...td, own: [...(td.own || []), x] } });
      toast('Задача добавлена — и в Todoist');
    } catch (e) { toast(`Не получилось добавить «${content}»: ${e.message}`); }
  }, { submitText: 'Добавить' });
};

// конкурсы книги: карточки с условиями, проверкой книги, кнопками «Текст», «Синопсис», почтой; плюс «на конкурс»
function bookContests(c, b, contests) {
  const free = c.data.w_contests.filter((x) => !contestBookIds(x).includes(b.id) && x.status !== 'done' && !(x.end && x.end < c.today));
  if (!contests.length && !free.length) return '';
  return `<div class="ct-wrap"><div class="row between" style="margin:4px 2px 10px"><h2 style="margin:0">Конкурсы</h2>${free.length ? `<select class="ct-join" data-chg="contest.addBookTo" data-b="${b.id}" aria-label="Отправить на конкурс"><option value="">+ на конкурс</option>${free.map((x) => opt(x.id, x.name, '')).join('')}</select>` : ''}</div>
    ${contests.map((x) => contestCard(c, x, { forBook: b.id })).join('')}</div>`;
}
changes['contest.addBookTo'] = async (v, el) => { if (!v) return; const x = app().ctx().data.w_contests.find((i) => i.id === v), ids = [...new Set([...contestBookIds(x), el.dataset.b])]; await app().store.put('w_contests', { ...x, bookIds: ids, bookId: ids[0], joinedBooks: { [el.dataset.b]: app().ctx().today, ...(x.joinedBooks || {}) } }); toast(`Книга на конкурсе «${x.name}»`); };

// Плитка «Сайт» на странице книги: бесплатный фрагмент и аннотация с крючком — одной кнопкой отсюда (окна те же, что в Сайт → Обзор)
const nfmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const onSite = (b) => { const s = siteState(); if (s === undefined) return undefined; if (!s) return null; return s.books.find((x) => sameTitle(x.title, b.title)) || false; };
function siteSub(b) {
  const s = onSite(b);
  if (s === undefined) return 'загружаю…';
  if (s === null) return 'нет связи с сайтом';
  if (!s) return 'книги нет на сайте';
  return s.frag ? `фрагмент до «${b.siteFragUpto || '…'}»` : 'фрагмента нет';
}
function siteCard(b) {
  const s = onSite(b);
  if (s === undefined) return '<div class="card"><h2>Сайт</h2><p class="small muted" style="margin:0">Загружаю сайт…</p></div>';
  if (s === null) return '<div class="card"><h2>Сайт</h2><p class="small muted" style="margin:0">Не получилось связаться с сайтом — проверьте интернет и обновите страницу.</p></div>';
  if (!s) return `<div class="card"><h2>Сайт</h2><p class="small muted" style="margin:0 0 10px">Этой книги пока нет на сайте. Добавьте её в админке → «Книги» → «+ Новая книга» — название как здесь.</p>
    <a class="small-btn" href="${SITE_ADMIN}" target="_blank" rel="noopener">Открыть админку</a></div>`;
  return `<div class="card"><h2>Сайт</h2>
    <div class="list">
      <a class="item row between" href="#" data-act="site.frag" data-id="${b.id}"><span>Бесплатный фрагмент<span class="sub">${s.frag ? `до «${esc(b.siteFragUpto || '…')}» · ${nfmt(s.frag)} зн.` : 'пока нет — выбрать главы'}</span></span><span class="small-btn">${s.frag ? 'Изменить' : 'Выбрать главы'}</span></a>
      <a class="item row between" href="#" data-act="site.push" data-id="${b.id}"><span>Аннотация и крючок<span class="sub">${[s.ann ? 'аннотация есть' : 'аннотации нет', s.tagline ? 'крючок есть' : 'крючка нет'].join(' · ')}</span></span><span class="small-btn">Обновить</span></a>
      <a class="item row between" href="${esc(s.page)}" target="_blank" rel="noopener"><span>Страница книги на сайте<span class="sub">${esc(s.page.replace(/^https?:\/\//, ''))}</span></span><span>${ic('chevron')}</span></a>
    </div></div>`;
}

// «Запуск» — всё для старта книги одним списком; пункты отмечаются сами (writer/js/launchlist.js)
const KIND_DOT = { chapter: 'var(--text)', sub: 'var(--good)', mail: 'var(--accent-2)', ad: 'var(--warn, #c08a2b)', contest: 'var(--link)', discount: 'var(--down, #b0413e)' };
function timelineHtml(ev, today) {
  if (!ev.length) return '';
  const wd = (d) => ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][new Date(d + 'T00:00:00Z').getUTCDay()];
  const byDay = {}; for (const e of ev) (byDay[e.date] ||= []).push(e);
  const days = Object.keys(byDay).sort(), next = days.find((d) => d >= today);
  return `<div class="lt-cal"><div class="mk-sub" style="margin-top:16px">Календарь запуска</div>${days.map((d) => `<div class="lt-day${d < today ? ' past' : ''}${d === today ? ' now' : ''}${d === next && d !== today ? ' next' : ''}">
    <div class="lt-date"><b>${d.slice(8, 10)}.${d.slice(5, 7)}</b><span>${d === today ? 'сегодня' : wd(d)}</span></div>
    <div class="lt-ev">${byDay[d].map((e) => `<div><i style="background:${KIND_DOT[e.kind]}"></i><span>${esc(e.text)}${e.sub ? ` <span class="muted">· ${esc(e.sub)}</span>` : ''}${e.kind === 'chapter' ? ` <span class="muted">· ${e.planned ? (d <= today ? 'план; выход не подтверждён' : 'запланировано') : 'отмечено как выложенное'}</span>` : e.planned && e.kind === 'mail' ? ` <span class="muted">· ${d <= today ? 'отправка не подтверждена' : 'в очереди'}</span>` : ''}</span></div>`).join('')}</div></div>`).join('')}</div>`;
}
function launchProgress(L) {
  const count = `${L.done} из ${L.total}`;
  if (L.next) return `${count} · ${L.next.text.toLowerCase()}`;
  if (L.unknown) return `${count} · не всё проверено`;
  return `${count} · ${L.mode === LAUNCH_LITNET ? 'обязательное заполнено' : 'всё готово по списку'}`;
}

acts['wbook.launchMode'] = async (d) => {
  const a = app(), b = a.ctx().wbooksById[d.id];
  if (!b || ![LAUNCH_STANDARD, LAUNCH_LITNET].includes(d.mode) || launchMode(b) === d.mode) return;
  await a.store.patch('w_books', b.id, { launchMode: d.mode });
  toast(d.mode === LAUNCH_LITNET ? 'Для этой книги: сначала Литнет' : 'Для этой книги: полный чек-лист');
};

function launchCard(c, b, L, T = []) {
  const litnet = L.mode === LAUNCH_LITNET;
  const rows = (items) => `<div class="list">${items.map((x) => {
    const status = x.ok ? '✓' : x.ok === null ? '—' : '○';
    const contents = `<span><span class="${x.ok ? 'up' : x.ok === null || x.soft ? 'muted' : 'warnc'}" style="display:inline-block;width:20px">${status}</span><b style="font-weight:${x.ok ? 500 : 600}">${esc(x.text)}</b><span class="sub" style="margin-left:24px">${esc(x.hint)}</span></span>`;
    if (x.action === 'pub.mark') return `<button type="button" class="item row between" data-act="pub.mark" data-id="${esc(b.id)}" data-pf="Литнет" data-ch="${esc(x.chapter)}" style="text-align:left;width:100%;gap:12px">${contents}</button>`;
    const dest = x.href ? `href="${esc(x.href)}"` : `href="#" data-act="go" data-to="${esc(x.to)}"`;
    return `<a class="item row between" ${dest} style="gap:12px">${contents}</a>`;
  }).join('')}</div>`;
  return `<div class="card"><div class="row between"><h2 style="margin:0">Запуск книги</h2><span class="small muted">${L.done} из ${L.total}</span></div>
    <div class="seg" role="group" aria-label="Чек-лист этой книги" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px">
      <button type="button"${!litnet ? ' class="on"' : ''} aria-pressed="${!litnet}" data-act="wbook.launchMode" data-id="${esc(b.id)}" data-mode="${LAUNCH_STANDARD}">Полный чек-лист</button>
      <button type="button"${litnet ? ' class="on"' : ''} aria-pressed="${litnet}" data-act="wbook.launchMode" data-id="${esc(b.id)}" data-mode="${LAUNCH_LITNET}">Сначала Литнет</button>
    </div>
    ${litnet ? '<p class="small muted" style="margin:8px 0 0">Режим только для этой книги. Сайт, рассылка, рекламная метка и реклама не нужны для старта. Ничего не публикуется и не отправляется из чек-листа.</p>' : ''}
    <div class="progress" style="margin:10px 0 6px"><i style="width:${L.total ? (L.done / L.total * 100).toFixed(0) : 0}%"></i></div>
    ${litnet ? `${rows(L.items.filter((x) => !x.soft))}<details style="margin-top:12px"><summary class="small">Дополнительно, если понадобится</summary>${rows(L.items.filter((x) => x.soft))}</details>` : rows(L.items)}
    <p class="small muted" style="margin:10px 0 0">Список показывает отметки в Мастерской и данные подключённых разделов, а не проверяет публикацию на Литнете.</p>${timelineHtml(T, c.today)}</div>`;
}
