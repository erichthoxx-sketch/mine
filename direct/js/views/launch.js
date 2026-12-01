// План запуска рекламы книги по фазам: подготовка → бесплатные главы (копим библиотеку) → подписка (продаём).
// Даты и ссылка берутся сами (Мастерская, сайт), цели — из Метрики. В Директе приложение само ничего не включает:
// кампанию запускает владелица в кабинете, здесь — что и когда сделать, конструктор черновика и цифры теста.
import { esc, forms, changes, toast, ask, N, opt } from '../../../js/ui.js';
import { rub, num, fmtShort, fmtMonth } from '../../../js/format.js';
import { launchMetrics, PHASES } from '../launchcalc.js';
import { resolvedLaunch, saveLaunch as saveL, goalSwitch } from './launchctx.js';
import { actBtn } from './common.js';
import { demo } from '../demo.js';
import { bookCampaignsHtml } from './attribution.js';
import { landingId, sameLandingCampaigns } from '../attribution.js';
import { campaignGoalEvidence, spendEvidence } from '../portfolio.js';
import { readyGoalActs } from './pult.js';

const app = () => window.__app;
const saveLaunch = (patch) => saveL(app(), app().ui.launchId, patch); // план открытой книги
const money = (v) => v == null ? '—' : rub(v, 0);
const limitLabel = (p) => p.money.purchaseOnly ? (p.money.budget == null ? 'лимит не подтверждён' : money(p.money.budget) + ' ' + ({week:'в неделю',day:'в день',period:'на период'}[p.money.limitKind] || '')) : money(p.money.budget);
const SRC = { workshop: 'из Мастерской', site: 'с сайта', plan: 'вписано здесь' };
const MANUAL = ['creativeReady', 'limitVerified', 'goalVerified', 'buySwitched', 'limit2Verified'];
const phaseRange = (p, id) => (id === 'prep' ? (p.pubDate ? `до ${fmtShort(p.pubDate)}` : '') : id === 'free' ? (p.pubDate ? `${fmtShort(p.pubDate)}${p.subDate ? ' – ' + fmtShort(p.subDate) : ''}` : '') : p.subDate ? `с ${fmtShort(p.subDate)}` : 'дата не известна');

// Шкала фаз и «что сейчас» — общая для Обзора и плана
export function launchStrip(p) {
  const i = PHASES.findIndex((x) => x.id === p.phase);
  return `<div class="fl-phases">${PHASES.map((x, k) => `<div class="fl-ph ${k < i ? 'past' : k === i ? 'on' : ''}"><span class="fl-dot"></span><b>${x.name}</b><span class="small muted">${esc(phaseRange(p, x.id))}</span></div>`).join('')}</div>`;
}
const stepRow = (s) => `<div class="fl-check-item ${s.ok ? 'fl-check-done' : ''}">${MANUAL.includes(s.flag) ? `<input type="checkbox" data-chg="fl.check" data-k="${s.flag}"${s.ok ? ' checked' : ''}>` : `<span class="fl-check-icon" aria-hidden="true">${s.ok ? '✓' : '○'}</span>`}<span>${esc(s.text)}${!s.ok && s.how ? `<span class="sub">${esc(s.how)}</span>` : ''}</span></div>`;
const FLAG = { creative: 'creativeReady', limit: 'limitVerified', goal: 'goalVerified', switch: 'buySwitched', limit2: 'limit2Verified' };
export const phaseSteps = (p) => (p.steps[p.phase] || []).map((s) => ({ ...s, flag: FLAG[s.id] }));

// Догнать тех, кто добавил книгу в библиотеку, но не купил: условие ретаргетинга по целям Метрики (справка Яндекса: «в качестве
// условия можно использовать любую цель, созданную в Яндекс Метрике»). Размер — порядок: в Метрике это достижения целей, а не люди.
function retargetHtml(p) {
  if (!p.lib || !p.buy) return '';
  return `<div class="card fl-panel"><details class="d-more"><summary>Догнать тех, кто добавил книгу, но не купил</summary>
    <p class="small">Это самые тёплые читательницы: книга им уже понравилась. Реклама в сетях им напомнит о книге — особенно в старт подписки и в дни скидки. Размер аудитории проверяйте в кабинете: разность двух целей не равна числу читательниц. Цели относятся ко всем книгам автора; для конкретного романа нужен проверенный сегмент.</p>
    <div class="list fl-how">
      <div class="item"><b>1. Условие</b><div class="small">В Директе — условие ретаргетинга (в настройках группы объявлений или в разделе «Ретаргетинг и аудитории», смотря какой у вас интерфейс): цель Метрики «${esc(p.lib.name)}» за 30 дней. Если в условии можно исключить цель — исключите «${esc(p.buy.name)}», чтобы не тратиться на тех, кто уже купил.</div></div>
      <div class="item"><b>2. Кампания</b><div class="small">Отдельная кампания только в рекламной сети с этим условием, ссылка — та же страница книги на Литнете. Небольшой бюджет: аудитория маленькая, частые показы раздражают.</div></div>
      <div class="item"><b>3. Объявление</b><div class="small">Для своих: про то, что вышло дальше, старт подписки или скидку — без сюжетных поворотов. Например: «Продолжение уже на Литнете».</div></div>
    </div>
    <p class="small muted">Если в Директе нет нужной цели или условия — проверьте, что счётчик Метрики привязан к рекламному кабинету (⚙ Настройки → «Яндекс Метрика»).</p></details></div>`;
}

// Настройка кампании под книгу — конкретно, на цифрах плана
function setupHtml(p) {
  if (p.money.purchaseOnly) return `<div class="list fl-how">
    <div class="item"><b>Цель</b><div class="small">Только «${esc(p.buy.name)}». Не заменять библиотекой и не смешивать статистику двух кампаний.</div></div>
    <div class="item"><b>Лимит</b><div class="small">${esc(limitLabel(p))}. Сверять с кабинетом; приложение не меняет настройки.</div></div>
    <div class="item"><b>Первые дни</b><div class="small">Проверять показы, расходы и поступление целевых событий. Не менять цену цели из-за первых малых выборок. Целевое событие не доказывает продажу конкретной книги.</div></div></div>`;
  const lib = p.lib?.name || 'Добавление в библиотеку', buy = p.buy?.name || 'Покупка книги', lv = p.libValue;
  return `<div class="list fl-how">
    <div class="item"><b>Тип и места</b><div class="small">Единая перфоманс-кампания: поиск и рекламная сеть вместе. На поиске — те, кто ищет такие книги; в сетях — обложка, которая цепляет глаз.</div></div>
    <div class="item"><b>Куда ведёт</b><div class="small">Страница книги на Литнете${p.bookUrl ? `: <span class="muted">${esc(p.bookUrl)}</span>` : ' (ссылка появится после создания книги)'}. Не на сайт: каждый лишний шаг теряет часть читателей.</div></div>
    <div class="item"><b>Стратегия и цели</b><div class="small">«Максимум конверсий», модель оплаты — как в кабинете Директа. Целевые действия: «${esc(lib)}» и «${esc(buy)}»${lv?.value != null ? ` с оценочной ценностью библиотеки ≈ ${money(lv.value)} по зрелым когортам` : ''}. До подписки можно собирать библиотеки, после открытия — тестировать покупки. При менее чем 10 рекламных покупках за неделю алгоритму может не хватать данных, но это не запрет на тест. Смена цели — только вручную, после проверки цены и бюджета.${lv?.measured ? `<span class="sub">Оценка по зрелой когорте читательниц, которые добавили книгу и позже купили: ${Math.round(lv.share * 100)} %. Это прогноз, не подтвержденный доход.</span>` : '<span class="sub">Ценность добавления в библиотеку пока неизвестна: общие количества добавлений и покупок в Метрике не показывают, сколько купило именно после добавления.</span>'}</div></div>
    <div class="item"><b>Бюджет</b><div class="small">Всего ${money(p.money.budget)}${p.money.src === 'direct' ? ` (из Директа: ${esc(p.money.srcText)})` : ''}: на бесплатные главы ${money(p.money.freeBudget)} (≈ ${money(p.money.freeWeek)} в неделю), на подписку ${money(p.money.paidBudget)} (≈ ${money(p.money.paidWeek)} в неделю, три недели). Ставьте недельный бюджет, а не дневной — Директу нужна свобода распределять.</div></div>
    <div class="item"><b>Объявления</b><div class="small">2–3 заголовка про главный конфликт и троп, а не про жанр вообще; обложка — для сетей. Обещание должно совпадать с книгой.</div></div>
    <div class="item"><b>Минус-слова сразу</b><div class="small">бесплатно, скачать, fb2, epub, txt, торрент, аудиокнига, фильм, сериал, краткое содержание — приложение потом само подскажет новые по запросам.</div></div>
    <div class="item"><b>Чего не делать</b><div class="small">Первые 7 дней не менять настройки (Директ учится), не поднимать ставки ради скорости, не судить по 2–3 дням.</div></div>
  </div>`;
}

export function launchView(a, id = null) {
  const L = resolvedLaunch(a, id);
  if (!L) return { html: '<div class="card"><h2>Запуск книги</h2><p class="muted">Здесь появится план, когда в Мастерской будет книга в статусе «В процессе».</p></div>' };
  a.ui.launchId = L.id;
  const c = a.ctx(), { fl, plan: p, budget: bc } = L, stats = a.snap('stats') || {};
  const main = a.snap('main') || { campaigns: [] };
  const available = (main.campaigns || []).filter((x) => x.state !== 'ARCHIVED');
  const running = !!fl.actualStart, steps = phaseSteps(p), done = steps.filter((s) => s.ok).length;
  const bookId = landingId(p.bookUrl), peers = sameLandingCampaigns(bookId, main.campaigns, main.ads);
  const otherBuy = peers.some((x) => x.id !== p.picked?.id && x.state === 'ON' && p.buy && String(x.goal) === String(p.buy.id));
  const switchAction = !otherBuy ? readyGoalActs(a).find(x=>String(x.campaign)===String(p.picked?.id)) : null;
  const verifiedGoal = (g) => g&&fl.actualStart&&p.picked&&spendEvidence(stats,fl.actualStart,c.today,{today:c.today}).ready&&campaignGoalEvidence(stats,p.picked,L.m,g.id,fl.actualStart,c.today,c.today) ? g.id : null;
  const xl = launchMetrics({ ...fl, royalty: '', budget: p.money.budget }, { daily: stats.daily || [], conv: stats.conv || [], today: c.today, goalId: verifiedGoal(p.lib) });
  const xb = launchMetrics({ ...fl, royalty: p.royalty || '', budget: p.money.budget }, { daily: stats.daily || [], conv: stats.conv || [], today: c.today, goalId: verifiedGoal(p.buy) });
  return { html: `
    ${demo.on ? '<div class="alert">Открыт пример данных: план можно заполнять, но кампании примера к нему не привязываются.</div>' : ''}
    <div class="card fl-panel">
      <div class="row between"><h2 style="margin:0">Запуск «${esc(p.book)}»</h2>${p.daysToNext != null && p.daysToNext >= 0 ? `<span class="small muted">${p.daysToNext === 0 ? 'сегодня' : `через ${num(p.daysToNext)} дн.`}: ${esc(p.next.text)}</span>` : ''}</div>
      ${launchStrip(p)}
      <h3 class="fl-now">Сейчас: ${p.phase === 'prep' ? 'готовим кампанию' : p.phase === 'free' ? 'копим добавления в библиотеку' : 'продаём подписку'} <span class="small muted">${done} из ${steps.length}</span></h3>
      <div class="fl-checklist">${steps.map(stepRow).join('')}</div>
      ${otherBuy ? '<p class="small muted">На эту книгу уже включена отдельная кампания на покупки. Не меняйте цель основной автоматически; сравните обе кампании.</p>' : ''}
      ${switchAction ? `<div class="row" style="margin-top:10px">${actBtn(switchAction, `Сменить цель на «${esc(p.buy.name)}»`, 'primary')}<span class="small muted">проверь цену покупки и бюджет перед подтверждением</span></div>` : ''}
    </div>
    <div class="card fl-panel"><div class="row between"><h2 style="margin:0">Деньги</h2><span class="small muted">${esc(limitLabel(p))} ${p.money.src === 'direct' ? '· из Директа' : p.money.purchaseOnly ? '' : '· план'}</span></div>
      <div class="fl-checklist">${bc.lines.map((l) => `<div class="fl-check-item ${l.ok ? 'fl-check-done' : ''}"><span class="fl-check-icon" aria-hidden="true">${l.ok ? '✓' : '!'}</span><span>${l.k === 'month' ? `${esc(fmtMonth(l.month))}: ` : ''}${esc(l.text)}</span></div>`).join('')}</div>
      ${p.money.purchaseOnly ? '<p class="small muted">Расход и цели покупки оцениваются отдельно от библиотеки. Роялти из «Доходов» — по всем источникам.</p>' : `      <p class="small muted">Цена клика — ${esc(bc.cpcSrc)} (${String(Math.round(bc.cpc * 10) / 10).replace('.', ',')} ₽), доля «в библиотеку» для рекламы — ${String(Math.round(bc.cr * 1000) / 10).replace('.', ',')} % (половина от вашей по Метрике). Цели месяцев — из «Доходов». Пересчитывается само, когда появятся данные кампании.</p>`}</div>
    <div class="card fl-panel"><details class="d-more"${p.phase === 'prep' ? ' open' : ''}><summary>Как настроить кампанию под книгу</summary>${setupHtml(p)}</details></div>
    ${p.phase !== 'prep' && !p.money.purchaseOnly ? retargetHtml(p) : ''}
    <div class="card fl-panel"><details class="d-more"${!p.subDate || !p.bookUrl ? ' open' : ''}><summary>Даты, ссылка и деньги</summary>
      <p class="small muted">Первая глава — ${p.pubDate ? `${fmtShort(p.pubDate)} (${SRC[p.src.pub]})` : 'не задана'} · старт подписки — ${p.subDate ? `${fmtShort(p.subDate)} (${SRC[p.src.sub]})` : 'пока не известен: поставьте на сайте в книге «Дата старта подписки» или здесь'} · ссылка — ${p.bookUrl ? SRC[p.src.url] : 'нет'}${p.royalty ? ` · доход с покупки ≈ ${money(p.royalty)}` : ''}</p>
      <form data-form="fl.plan" class="settings-form fl-form">
        <div class="f2"><div><label>Первая глава</label><input name="publicationDate" type="date" value="${esc(p.pubDate)}"></div>
          <div><label>Старт подписки</label><input name="subscriptionDate" type="date" value="${esc(p.subDate)}"></div></div>
        <div class="f2">${p.money.src === 'direct' || p.money.purchaseOnly ? `<div><label>Лимит — из Директа</label><input value="${esc(limitLabel(p))}" disabled><span class="small muted">${esc(p.money.srcText)} в кампании «${esc(p.picked?.name || '')}»; меняется в кабинете</span></div>` : `<div><label>Бюджет, ₽ (пока нет кампании)</label><input name="budget" inputmode="decimal" value="${esc(fl.budget)}"></div>`}
          <div><label>Доход с одной покупки, ₽</label><input value="${esc(p.royalty?money(p.royalty):'Нет продаж книги')}" disabled></div></div>
        <label>Ссылка на книгу на Литнете</label><input name="bookUrl" type="url" value="${esc(fl.bookUrl)}" placeholder="${esc(p.bookUrl || 'https://litnet.com/ru/book/...')}">
        <div class="row d-save"><button type="submit" class="primary">Сохранить</button></div>
      </form></details></div>
    <div class="card fl-panel"><details class="d-more"${p.phase === 'prep' && !p.picked ? ' open' : ''}><summary>Кампания${p.picked ? `: «${esc(p.picked.name)}»` : ''}</summary>
      <label for="flCampaign">Кампания этого запуска</label>
      <select id="flCampaign" data-chg="fl.campaign"><option value="">Не выбрана</option>${available.map((x) => opt(x.id, x.name + (x.state === 'ON' ? ' · включена' : ' · не запущена'), fl.campaignId)).join('')}</select>
      <p class="small"><a href="https://direct.yandex.ru/" target="_blank" rel="noopener">Открыть Яндекс Директ ↗</a> · <button class="link" data-act="d.reload">Обновить кампании</button></p>
    </details></div>
    ${bookCampaignsHtml(a, bookId, { always: true })}
    <div class="card fl-panel"><h2>Цифры выбранной кампании запуска</h2>
      ${!running ? `<p class="small">Когда включите кампанию в кабинете, отметьте день — с него считаются расход, библиотека и покупки именно этого запуска.</p>
        <form data-form="fl.launch" class="settings-form fl-form"><label>День начала показов</label><input type="date" name="actualStart" value="${c.today}" max="${c.today}" required>
        <div class="row d-save"><button class="primary" type="submit"${p.picked ? '' : ' disabled'}>Я включила рекламу</button></div></form>${p.picked ? '' : '<p class="small muted">Сначала выберите кампанию выше.</p>'}`
      : `<div class="tiles d-tiles fl-tiles">
          <div><div class="k">Расход</div><div class="v">${money(xl.spent)}</div><div class="s">${p.money.purchaseOnly ? 'за весь выбранный период' : 'из ' + money(xl.budget)}</div></div>
          <div><div class="k">Клики</div><div class="v">${num(xl.clicks)}</div></div>
          <div><div class="k">В библиотеку</div><div class="v">${xl.conversions == null ? '—' : num(xl.conversions)}</div><div class="s">${xl.cpa != null ? `по ${money(xl.cpa)}` : ''}</div></div>
          <div><div class="k">Покупки</div><div class="v">${xb.conversions == null ? '—' : num(xb.conversions)}</div><div class="s">${xb.cpa != null ? `по ${money(xb.cpa)}` : ''}</div></div>
        </div>
        <p class="small muted">С ${fmtShort(fl.actualStart)}, только кампания «${esc(p.picked?.name || fl.campaignId)}». Покупки — те, что Директ отнёс к рекламе; настоящий доход сверяется в «Доходах».</p>
        <form data-form="fl.fixDate" class="settings-form"><div class="row"><input type="date" name="actualStart" value="${esc(fl.actualStart)}" max="${c.today}" required><button type="submit">Исправить дату</button></div></form>`}
    </div>` };
}

forms['fl.plan'] = async (fd) => {
  const budget = fd.has('budget') ? N(fd.get('budget')) : resolvedLaunch(app()).fl.budget; // из Директа — поле закрыто
  if (!(budget > 0)) { toast('Бюджет должен быть больше нуля'); return false; }
  const pub = fd.get('publicationDate') || '', sub = fd.get('subscriptionDate') || '';
  if (pub && sub && sub < pub) { toast('Подписка не может начаться раньше первой главы'); return false; }
  const { plan } = resolvedLaunch(app());
  // своё вписывается только если отличается от того, что пришло из Мастерской и с сайта — иначе источник остаётся главным
  await saveLaunch({
    budget, royalty: '',
    ...(pub && pub !== (plan.wb?.publishStart || '') ? { publicationDate: pub, pubManual: true } : { pubManual: false }),
    subscriptionDate: sub && sub !== (plan.sb?.startDate || '') ? sub : '',
    bookUrl: String(fd.get('bookUrl') || '').trim(),
  });
  toast('Сохранено');
};
changes['fl.check'] = async (value, el, on) => { if (MANUAL.includes(el.dataset.k)) await saveLaunch({ [el.dataset.k]: !!on }); };
changes['fl.campaign'] = async (value) => { await saveLaunch({ campaignId: String(value || '') }); };
forms['fl.launch'] = async (fd) => {
  const fl = resolvedLaunch(app()).fl, date = String(fd.get('actualStart') || '');
  if (fl.actualStart) { toast('Старт уже отмечен'); return false; }
  if (!date || date > app().ctx().today) { toast('Проверьте дату'); return false; }
  if (!(await ask(`Отметить ${fmtShort(date)} как день начала показов? В Директе это ничего не включает.`, 'Отметить'))) return false;
  await saveLaunch({ actualStart: date });
  toast('Отмечено — цифры запуска считаются с этого дня');
};
forms['fl.fixDate'] = async (fd) => {
  const date = String(fd.get('actualStart') || '');
  if (!date || date > app().ctx().today) { toast('Проверьте дату'); return false; }
  await saveLaunch({ actualStart: date }); toast('Дата исправлена');
};
