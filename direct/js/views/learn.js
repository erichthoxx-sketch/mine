import { conversionEvidence, missingConversionsDuringSpend } from '../evidence.js';
import { campaignGoalIssue, spendEvidence } from '../portfolio.js';
import { goalsOf } from '../pult.js';
// «Учёба»: наставник по ходу теста. Три вкладки:
//  • Сейчас — этап теста и что делать сегодня, разбор динамики (неделя к неделе, что изменилось после правок);
//  • Настройка — подключение шаг за шагом;
//  • Курс — уроки на ваших же цифрах, с вопросом-проверкой и практическим заданием (прогресс сохраняется).
import { esc, acts, forms, changes, toast, N } from '../../../js/ui.js';
import { packageText, sendToChat } from './ai.js';
import { rub, num, pct } from '../../../js/format.js';
import { addDays, outageSet } from '../../../js/calc.js';
import { ic } from '../../../js/icons.js';
import { auditCampaign, goalHints, totals, budgetPace, queryHints, testStage, weekInsights, goalWeekInsight, goalTotals, changeEffects, adFatigue, FATIGUE, DEFAULT_TEST_BUDGET, MIN_CLICKS } from '../dcalc.js';
import { metrikaOf } from './metrika.js';
import { royaltyPerSale } from '../mcalc.js';
import { logOf, demo } from '../demo.js';
import { setupCard, setupSteps } from './setup.js';
import { experimentsView } from './experiments.js';
import { strategyText, actBtn } from './common.js';

const app = () => window.__app;
const saveD = (patch) => app().store.saveSettings({ direct: { ...(app().ctx().settings.direct || {}), ...patch } });

// ---------- данные для живых примеров ----------
function live(a) {
  const c = a.ctx(), t = c.today, main = a.snap('main') || { campaigns: [], ads: [], groups: [] }, stats = a.snap('stats') || {};
  const daily = stats.daily || [], d = c.settings.direct || {};
  const budget = Number(d.testBudget) || DEFAULT_TEST_BUDGET;
  const from = d.testFrom || main.campaigns.map((x) => x.start).filter(Boolean).sort()[0] || '';
  const w = totals(daily, addDays(t, -6), t);
  const neg = Object.fromEntries(main.campaigns.map((x) => [x.id, x.negatives || []]));
  const m = metrikaOf(c), skip = outageSet(c.data.days || []);
  const g30 = m?.counterId ? goalTotals(daily, stats.conv || [], addDays(t, -29), t, { goals: m.main, skip }) : null;
  return { m, skip, g30, c, t, main, stats, daily, d, budget, from, w, pace: budgetPace(daily, { budget, from: from || addDays(t, -29), today: t }), hints: queryHints(stats.queries, neg), camp0: main.campaigns[0] };
}

// ---------- этапы теста ----------
const STAGES = [
  ['prep', 'Подготовка'], ['start', 'Дни 1–3: запуск'], ['clean', 'Дни 4–7: чистка'], ['optimize', 'Дни 8–14: улучшение'], ['results', 'Итоги'],
];
const STAGE_TEXT = {
  prep: { what: 'Тест ещё не начался.', todo: ['Выложено 5–7 глав и есть первые отклики — реклама должна вести на живую книгу.', 'В кабинете стоит недельный бюджет или дневной лимит (шаг 5 «Настройки»).', 'В каждой группе 2–3 разных объявления — Директ сам выберет лучшее.', 'Дата старта теста — в Настройках (по ней считается этап).'] },
  start: { what: 'Директ «учится»: подбирает, кому показывать. Цифры скачут — это нормально.', todo: ['Ничего не меняйте, кроме явного мусора в запросах («скачать», «бесплатно»…).', 'Проверьте, что объявления прошли модерацию (Обзор → «Что сделать сейчас»).', 'Свяжите кампанию с «Доходами», если ещё не сделали.'] },
  clean: { what: 'Самое полезное время для чистки: накопились настоящие запросы людей.', todo: ['Раз в 2–3 дня: кампания → «Запросы» → лишнее в минус.', 'Смотрите на запросы с расходом: именно они съедают бюджет.', 'Одна правка за раз — так видно, что сработало (разбор ниже).'] },
  optimize: { what: 'Данных уже достаточно, чтобы отделять работающее от лишнего.', todo: ['Остановите фразы, где 300+ показов и CTR ниже 0,5 %.', 'Сравните объявления: у какого выше CTR — то и оставьте, слабое замените новым.', 'Попросите ИИ-помощника о полном разборе.'] },
  results: { what: 'Время подвести итоги теста.', todo: ['В «Доходах» → «Реклама» → «Мой таргет» сравните расход и «доход сверх обычного».', 'Окупилось или почти — продолжайте и расширяйте понемногу (+20–30 % к лимиту).', 'Не окупилось — меняйте объявление или аудиторию, а не просто добавляйте денег.', 'Спросите ИИ-помощника: «Подведи итоги теста и предложи, что делать дальше».'] },
};

function nowTab(a) {
  const L = live(a), st = testStage({ from: L.from, today: L.t, spent: L.pace.spent, budget: L.budget }), tx = STAGE_TEXT[st.key];
  const gi = L.m?.counterId ? goalWeekInsight(L.daily, L.stats.conv || [], L.t, L.m.main, L.skip) : null;
  const ins = [...(gi ? [gi] : []), ...weekInsights(L.daily, L.t)];
  const eff = changeEffects(L.daily, logOf(a), L.t).sort((x, y) => y.log.at.localeCompare(x.log.at)).slice(0, 4);
  const KIND = { good: 'up', bad: 'down', warn: 'warnc', calm: '', few: 'muted' };
  const ch = (v) => (v == null ? '—' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} %`);
  return `<div class="card"><div class="row between"><h2 style="margin:0">Этап теста</h2>${st.day ? `<span class="small muted">день ${st.day} · потрачено ${rub(L.pace.spent, 0)} из ${rub(L.budget, 0)}</span>` : ''}</div>
      <div class="l-stages">${STAGES.map(([k, t]) => `<span class="l-stage ${k === st.key ? 'on' : STAGES.findIndex((x) => x[0] === k) < STAGES.findIndex((x) => x[0] === st.key) ? 'past' : ''}">${t}</span>`).join('')}</div>
      <p>${tx.what}</p><p class="small"><b>Что делать сейчас:</b></p><ul class="small l-todo">${tx.todo.map((x) => `<li>${x}</li>`).join('')}</ul></div>
    <div class="card"><h2>Как идёт реклама</h2>
      ${ins.length ? `<div class="list">${ins.map((x) => `<div class="item"><div class="${KIND[x.kind]}"><b>${esc(x.text)}</b></div>${x.why ? `<div class="small">${esc(x.why)}</div>` : ''}<div class="small"><button class="link" data-act="l.lesson" data-k="${x.lesson}">Подробнее в уроке →</button></div></div>`).join('')}</div>` : '<p class="muted">Разбор появится, когда пройдёт хотя бы неделя рекламы.</p>'}</div>
    <div class="card"><h2>Что изменилось после ваших правок</h2>
      ${eff.length ? `<div class="list">${eff.map((x) => `<div class="item"><b>${esc(x.log.text)}</b><div class="small muted">${new Date(x.log.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · сравниваю 7 дней до и ${x.days} дн. после</div>
        ${x.enough ? `<div class="small">Клик: ${rub(x.before.cpc, 1)} → ${rub(x.after.cpc, 1)} (<span class="${x.cpc < 0 ? 'up' : 'down'}">${ch(x.cpc)}</span>) · CTR: ${pct(x.before.ctr, 1)} → ${pct(x.after.ctr, 1)} (<span class="${x.ctr > 0 ? 'up' : 'down'}">${ch(x.ctr)}</span>)</div>
          <div class="small">${x.cpc < -0.05 || x.ctr > 0.05 ? 'Похоже, правка помогла: реклама стала точнее.' : x.cpc > 0.1 && x.ctr < 0 ? 'После правки стало хуже. Посмотрите запросы — возможно, ушли и нужные показы.' : 'Заметной разницы нет — для одной правки это обычно. Смотрите дальше на продажи в «Доходах».'}</div>`
          : `<div class="small muted">Пока мало кликов (нужно хотя бы ${MIN_CLICKS} до и после) — подождите несколько дней, выводы делать рано.</div>`}</div>`).join('')}</div>`
        : '<p class="muted">Здесь появится разбор каждой правки через 3 дня после неё: стало ли дешевле и точнее. Так быстрее всего понять, что работает.</p>'}</div>`;
}

// ---------- практикум таргетолога ----------
// Каждая тема: суть (как делают профессионалы) → разбор на ваших данных → рабочий чек-лист → задача для ИИ.
const P = (s) => `<p>${s}</p>`;
const liveBox = (html) => `<div class="l-live">${ic('sparkle')} <span>${html}</span></div>`;
const words = (s) => String(s || '').replace(/["!+\[\]]/g, '').trim().split(/\s+/).filter((w) => w && !w.startsWith('-')).length;

const MODULES = [
  { id: 'arch', t: 'Структура аккаунта под книгу',
    body: () => P('Кампании и группы делят по <b>теплоте спроса</b> и <b>площадке</b>, потому что у них разная цена клика и разная конверсия. Смешаете — автостратегия начнёт «усреднять», сильные фразы недополучат бюджет, а цену покупки по каждому сегменту будет не посчитать.')
      + P('Рабочая схема для книги: <b>поиск, горячее</b> — «читать [троп] онлайн», «книги как [аналог]», «литнет [жанр]»; <b>поиск, тёплое</b> — жанр и тропы шире; <b>сети</b> — интересы и охват, отдельно. Одна группа = один смысл (один троп или один аналог) и 2–3 объявления именно под него — тогда текст объявления совпадает с запросом, и CTR выше.'),
    data: (L) => {
      const g = L.main.groups || [], kw = L.main.keywords || [], ads = (L.main.ads || []).filter((x) => x.state !== 'ARCHIVED');
      const wide = g.filter((x) => kw.filter((k) => k.gid === x.id).length > 15), one = g.filter((x) => ads.filter((a) => a.gid === x.id).length < 2);
      const mixed = (L.main.campaigns || []).filter((c) => c.strategy?.search && c.strategy?.network && c.strategy.search !== 'SERVING_OFF' && c.strategy.network !== 'SERVING_OFF');
      return liveBox(`Кампаний ${num((L.main.campaigns || []).length)}, групп ${num(g.length)}, фраз ${num(kw.length)}.${mixed.length ? ` Поиск и сети в одной кампании: ${mixed.map((c) => `«${esc(c.name)}»`).join(', ')} — расход по площадкам смешан.` : ''}${wide.length ? ` Группы с размытым смыслом (больше 15 фраз): ${wide.map((x) => `«${esc(x.name)}»`).join(', ')}.` : ''}${one.length ? ` Меньше двух объявлений: ${one.slice(0, 4).map((x) => `«${esc(x.name)}»`).join(', ')} — нечего сравнивать.` : ''}${!mixed.length && !wide.length && !one.length ? ' Структура выглядит чистой.' : ''}`);
    },
    check: ['Поиск и сети — в разных кампаниях (или осознанно в одной единой кампании)', 'В каждой группе один смысл: один троп или один аналог', 'В каждой группе 2–3 объявления под её смысл', 'Есть отдельная группа «книги как [аналог]»'],
    ai: 'Проведи аудит структуры аккаунта. Предложи конкретную структуру кампаний и групп под эту книгу (названия групп, по 5–10 фраз в каждую, какие объявления нужны), чтобы цена покупки считалась отдельно по каждому сегменту. Новые фразы — действием keywords в существующие группы.' },

  { id: 'sem', t: 'Семантика: кластеры, операторы, кросс-минусовка',
    body: () => P('Кластеры для книги: <b>жанр + действие</b> («любовное фэнтези читать»), <b>тропы</b> («истинная пара», «попаданка», «академия магии»), <b>аналоги</b> («книги как …»), <b>площадка</b> («литнет …»). Однословные и двусловные широкие фразы почти всегда сливают бюджет на случайные запросы.')
      + P('Операторы Яндекса: <b>"…"</b> — без добавочных слов, <b>!слово</b> — точная форма, <b>+</b> — учитывать предлог, <b>[…]</b> — порядок слов, <b>-слово</b> — минус. Кросс-минусовка: если в одной группе «любовное фэнтези», а в другой «любовное фэнтези академия», в первую добавляют «-академия», чтобы запрос попадал в точную группу с точным объявлением.'),
    data: (L) => {
      const kw = L.main.keywords || [], short = kw.filter((k) => words(k.phrase) <= 2), kwS = L.stats.kw || {};
      const shortCost = short.reduce((s, k) => s + (kwS[k.id]?.cost || 0), 0), all = Object.values(kwS).reduce((s, x) => s + x.cost, 0);
      const junk = L.hints.reduce((s, h) => s + h.cost, 0);
      return liveBox(`Коротких фраз (1–2 слова): ${num(short.length)} из ${num(kw.length)}${all ? `, на них ${pct(shortCost / all, 0)} расхода` : ''}.${short.length ? ` Например: ${short.slice(0, 4).map((k) => `«${esc(k.phrase)}»`).join(', ')}.` : ''} На запросы со словами-мусором за 30 дней ушло ${rub(junk, 0)}.`);
    },
    check: ['Нет однословных фраз; двусловные — только точные', 'Фразы разбиты по кластерам (жанр, тропы, аналоги, площадка)', 'Сделана кросс-минусовка между группами', 'Минус-слова на уровне кампании (скачать, fb2, торрент… «бесплатно» — по ситуации)'],
    ai: 'Разбери семантику по поисковым запросам из данных: какие кластеры работают, какие сливают. Предложи новые точные фразы по тропам и аналогам (действие keywords), минус-слова (minus) и кросс-минусовку между группами. Объясни каждое решение одной фразой.' },

  { id: 'econ', t: 'Экономика книги: сколько можно платить за клик', calc: true,
    body: () => P('Отправная точка любого таргетолога — <b>допустимая цена покупки</b>: сколько вам приносит один новый читатель-покупатель. Для книги это роялти с неё <b>плюс</b> то, что он купит потом (следующие книги серии, подписка). Платить за покупателя больше — работать в минус.')
      + P('<b>Допустимая цена клика</b> = допустимая цена покупки × доля кликов, которые становятся покупкой. Если фактический клик дороже — масштабировать нельзя: сначала поднимают конверсию (совпадение объявления и страницы книги: обложка, аннотация, первые главы) или снижают цену клика (точнее фразы, минус-слова).'),
    data: (L) => {
      const e = L.d.econ || {}, crAuto = L.g30?.cr, cr = e.cr != null ? e.cr / 100 : crAuto, rev = Number(e.rev) || null;
      const maxCpc = rev && cr ? rev * cr : null, cur = L.w.cpc;
      return `<form data-form="l.econ" class="l-calc"><div class="f2"><div><label>Доход с одного покупателя, ₽</label><input name="rev" inputmode="decimal" value="${esc(e.rev ?? '')}" placeholder="например, 250"></div>
        <div><label>Из 100 кликов покупают, %</label><input name="cr" inputmode="decimal" value="${esc(e.cr ?? (crAuto != null ? String(Math.round(crAuto * 1000) / 10).replace('.', ',') : ''))}" placeholder="${crAuto != null ? 'по Метрике' : 'например, 3'}"></div></div>
        <div class="row"><button type="submit">Посчитать</button></div></form>
        ${maxCpc ? liveBox(`Покупатель может стоить до <b>${rub(rev, 0)}</b>, клик — до <b>${rub(maxCpc, 1)}</b>. ${cur != null ? (cur <= maxCpc ? `Сейчас клик ${rub(cur, 1)} — в норме, запас ${pct((maxCpc - cur) / maxCpc, 0)}: можно расширять.` : `Сейчас клик ${rub(cur, 1)} — <b>дороже допустимого</b>: сначала поднимайте конверсию или снижайте цену клика.`) : ''}${L.g30?.cpa != null ? ` Фактическая цена покупки за 30 дней — ${rub(L.g30.cpa, 0)}${L.g30.cpa > rev ? ' (выше допустимой)' : ''}.` : ''}`) : '<p class="small muted">Впишите доход с покупателя — приложение посчитает предел цены клика и сравнит с вашей.</p>'}`;
    },
    check: ['Посчитан доход с покупателя с учётом серии/подписки', 'Известна доля кликов, ставших покупкой (по Метрике)', 'Ставки или цель стратегии не выше допустимых'],
    ai: 'Посчитай юнит-экономику: допустимую цену покупки и клика по моим данным и доходу с покупателя (он указан в данных как econ). Покажи, какие кампании и фразы выше нормы и что с ними сделать.' },

  { id: 'goals', t: 'Метрика и цели: оптимизация на покупки',
    body: () => P('Счётчик Метрики автора на Литнете видит, что человек сделал после клика. Цель — событие-результат; когда счётчик привязан к кампании, Директ считает <b>конверсии</b> по каждой кампании и фразе (в приложении — по модели «последний значимый переход»). Сравнивать фразы нужно по <b>цене покупки</b>, а не по цене клика.')
      + P('Если покупок мало, стратегии с целью «покупка» не на чем учиться. Тогда оптимизируют на <b>ближнюю цель</b>, которая случается чаще и связана с покупкой (например, добавление в библиотеку — если такая цель есть в вашем счётчике), а покупку смотрят как главную метрику. Малые числа (1–2 покупки) — случайность: выводы по фразе — только когда она потратила больше пары средних покупок.'),
    data: (L) => (L.g30 ? liveBox(`За 30 дней: расход ${rub(L.g30.cost, 0)}, покупок по главной цели ${num(L.g30.conv)}${L.g30.cpa != null ? `, цена покупки ${rub(L.g30.cpa, 0)}` : ''}${L.g30.cr != null ? `, конверсия клика ${String(Math.round(L.g30.cr * 1000) / 10).replace('.', ',')} %` : ''}. Дни сбоя из «Доходов» не учтены.`) : liveBox('Метрика ещё не подключена: ⚙ Настройки → «Яндекс Метрика».')),
    check: ['Счётчик привязан ко всем кампаниям', 'Выбрана главная цель — покупка', 'Есть ближняя цель на случай, если покупок мало', 'Фразы сравниваются по цене покупки'],
    ai: 'Разбери кампании и фразы по цене покупки (конверсии по главной цели). Какие фразы стоит остановить, какие усилить, на какую цель лучше учить стратегию при моём числе покупок. Учитывай, что малые числа ненадёжны.' },

  { id: 'strategy', t: 'Стратегии, обучение и ставки',
    body: () => P('<b>Ручное управление</b> — полный контроль, удобно на старте и при малом бюджете, но требует регулярной работы со ставками. <b>Автостратегии</b> (максимум кликов, максимум конверсий, оплата за конверсии) подбирают ставки сами и учатся на данных: им нужен объём конверсий и время.')
      + P('Частые крупные правки (стратегия, цель, бюджет, большая чистка фраз) мешают обучению — после них стратегии снова нужно время. Поэтому меняют <b>одно за раз</b> и оценивают через 7 дней. При оплате за конверсии цена конверсии в настройке не должна превышать допустимую цену покупки (тема «Экономика книги»).'),
    data: (L) => liveBox((L.main.campaigns || []).filter((c) => c.state !== 'ARCHIVED').map((c) => `«${esc(c.name)}»: ${esc(strategyText(c.strategy) || 'стратегия не указана')}`).join('<br>') || 'Кампаний пока нет.'),
    check: ['Стратегия выбрана осознанно под объём конверсий', 'После смены стратегии — 7 дней без крупных правок', 'Цена конверсии/ставки не выше допустимых'],
    ai: 'Оцени стратегии моих кампаний: подходят ли они под мой объём кликов и покупок, где лучше ручные ставки, где автостратегия и на какую цель. Ставки предлагай действием bid только для кампаний с ручными ставками.' },

  { id: 'creative', t: 'Объявления: гипотезы и тесты',
    body: () => P('Тест — это <b>гипотеза</b>: «троп в заголовке даст больше покупок, чем жанр». В группе 2–4 варианта, и между ними отличается <b>один</b> элемент: заголовок, оффер («первые главы бесплатно»), картинка. Победителя выбирают по цене покупки, а при малом числе покупок — по CTR и отказам, и не раньше, чем у каждого варианта наберётся заметное число кликов (ориентир — сотня).')
      + P('Для книги работают: троп и конфликт в заголовке, эмоция и обещание в тексте, обложка или атмосферный арт в сетях. Превосходная степень («лучший») без подтверждения — отказ модерации.'),
    data: (L) => {
      const ads = (L.main.ads || []).filter((x) => x.state !== 'ARCHIVED'), rej = ads.filter((x) => x.status === 'REJECTED');
      return liveBox(`Объявлений ${num(ads.length)}${rej.length ? `, отклонено ${num(rej.length)}: ${rej.slice(0, 2).map((x) => `«${esc(x.title)}» — ${esc(x.note || 'причина в кабинете')}`).join('; ')}` : ''}.`);
    },
    check: ['В каждой группе 2–4 варианта, отличие в одном элементе', 'Записана гипотеза каждого теста', 'Победитель выбран по цене покупки или CTR+отказам на достаточных кликах'],
    ai: 'Предложи по 3 варианта объявлений для каждой группы (заголовок до 56 знаков, второй заголовок, текст до 81 знака) с гипотезой, что проверяет каждый вариант. Опирайся на тропы из поисковых запросов. Тексты меняются в кабинете — дай их списком, не действиями.' },

  { id: 'rsy', t: 'Сети (РСЯ): площадки и качество трафика',
    body: () => P('В сетях клики дешевле, но часть трафика — случайные нажатия, особенно в мобильных приложениях и играх. Качество смотрят по <b>отказам</b> и <b>покупкам</b> в Метрике, а не по CTR.')
      + P('Раз в неделю — отчёт по площадкам в кабинете Директа: площадки с расходом и без результата (много отказов, ноль целей) добавляют в <b>запрещённые площадки</b> в настройках кампании. Для книги в сетях хорошо работают визуальные объявления с обложкой.'),
    data: (L) => {
      const net = (L.main.campaigns || []).filter((c) => c.strategy?.network && c.strategy.network !== 'SERVING_OFF');
      const mr = L.stats.mrows || [];
      return liveBox(`${net.length ? `В сетях работают: ${net.map((c) => `«${esc(c.name)}»`).join(', ')}.` : 'Кампаний в сетях нет.'}${mr.length ? ' Отказы по кампаниям: ' + mr.slice(0, 4).map((r) => `${esc(r.name || r.cid)} — ${pct(r.bounce, 0)}`).join(', ') + '.' : ''}`);
    },
    check: ['Отчёт по площадкам — раз в неделю', 'Мусорные площадки — в запрещённые', 'Качество сетей оцениваю по отказам и покупкам'],
    ai: 'Оцени качество трафика из сетей по отказам и покупкам. Что сделать с кампаниями в сетях: оставить, урезать, перенастроить. Скажи, какие типы площадок обычно стоит запретить для рекламы книги.' },

  { id: 'fatigue', t: 'Выгорание рекламы: как заметить и не допустить',
    body: () => P('<b>Выгорание</b> — когда реклама, которая хорошо работала, постепенно перестаёт работать, хотя вы ничего не меняли. Причин две. <b>Объявление приелось</b>: одни и те же люди видят ту же картинку и заголовок снова и снова и перестают замечать — падает CTR, а за низкий CTR клик в аукционе обычно дорожает. <b>Аудитория «кончилась»</b>: самые заинтересованные читатели уже купили, и реклама показывается тем, кому книга интересна меньше, — кликают так же, а покупают реже.')
      + P('В сетях (РСЯ) объявления приедаются быстрее, чем на поиске: там их показывают тем же людям на разных сайтах, а на поиске человек сам ищет книгу. Узкая аудитория (например, один троп) выгорает быстрее широкой; высокие ставки и большой бюджет на маленькую аудиторию — тоже ускоряют.')
      + P('<b>Как приложение это ловит.</b> Для каждого объявления отдельно на поиске и в сетях сравнивает «свежие» дни (с 3-го по 16-й день показов) с последними 7 полными днями. Если CTR упал на 20 % и больше и это не случайность по статистике (z-критерий, 95 %) — «устаёт», на 40 % и больше — «выгорело». Дни сбоя не считаются. По кампании — доля покупок с клика за 14 дней против 28 дней до них: упала на 30 % и больше — аудитория «кончается». Ещё до всяких падений: объявлению в сетях 3 недели, на поиске 6–7 недель — напоминание подготовить замену.')
      + P('<b>Как не допустить.</b> В каждой группе 2–3 варианта, а не один — Директ сам распределит показы и выгорание идёт медленнее. Новый вариант готовьте <b>заранее</b> и добавляйте, не останавливая старый. Меняйте то, что люди видят первым: картинку в сетях, троп или конфликт в заголовке. Выгорело — остановите, если в группе есть другие рабочие варианты. Аудитория кончилась — расширяйте её (соседние тропы, книги-аналоги, новый сегмент), а не поднимайте ставки. К выходу новой книги или продолжения можно вернуться к старым читателям — там свежий повод.'),
    data: (L) => {
      const fs = adFatigue(L.stats.adDaily || [], L.t, { skip: L.skip }), n = (k) => fs.filter((f) => f.state === k).length;
      if (!fs.length) return liveBox(L.main.campaigns ? 'Данных по объявлениям пока нет — появятся после следующего обновления.' : 'Подключите Директ — приложение начнёт следить за каждым объявлением.');
      return liveBox(`Объявлений в показах: ${num(fs.length)}. ${n('burnt') ? `Выгорели: ${num(n('burnt'))}. ` : ''}${n('tiring') ? `Устают: ${num(n('tiring'))}. ` : ''}${n('soon') ? `Пора готовить замену: ${num(n('soon'))}. ` : ''}${n('fresh') ? `Держатся: ${num(n('fresh'))}. ` : ''}${n('young') + n('few') ? `Пока мало данных: ${num(n('young') + n('few'))} (нужно ≥ ${num(FATIGUE.minImpr)} показов за 7 дней и 3+ недели показов).` : ''}`);
    },
    check: ['В каждой группе 2–3 рабочих варианта', 'Замена готовится заранее — до падения CTR', 'Выгоревшее объявление останавливаю только при живых соседях в группе', 'При падении покупок с клика расширяю аудиторию, а не поднимаю ставки'],
    ai: 'Проверь мои объявления на выгорание (CTR и цена клика в первые недели против последней недели, отдельно поиск и сети) и аудитории на «исчерпание» (доля покупок с клика). Что остановить (действие pause, target ad — только если в группе есть другие рабочие варианты), что заменить и какие новые варианты объявлений сделать: по 2 на каждую уставшую группу, с другим тропом или картинкой. Тексты — списком.' },

  { id: 'rhythm', t: 'Ритм оптимизации',
    body: () => P('<b>Каждый день, 2 минуты</b>: расход в норме, нет отклонённых объявлений, нет сбоя. <b>Раз в 2–3 дня</b>: поисковые запросы → минус-слова. <b>Раз в неделю</b>: фразы и объявления по цене покупки, площадки сетей, разбор с ИИ и 1–2 изменения. <b>Раз в месяц</b>: окупаемость в «Доходах», решение о бюджете.')
      + P('Правило одной переменной и окно оценки 7 дней. Каждое изменение записывается в «Историю», а вкладка «Сейчас» через 3 дня показывает, что оно дало, — так копится собственная база знаний: что работает именно для ваших книг.'),
    data: (L) => {
      const log = logOf(app()).filter((x) => x.ok).sort((x, y) => y.at.localeCompare(x.at));
      const last = log[0], days = last ? Math.round((Date.now() - Date.parse(last.at)) / 86400000) : null;
      return liveBox(`${last ? `Последнее изменение ${days === 0 ? 'сегодня' : `${days} дн. назад`}: ${esc(last.text)}.` : 'Изменений пока не было.'} За 30 дней изменений: ${num(log.filter((x) => Date.now() - Date.parse(x.at) < 30 * 86400000).length)}.`);
    },
    check: ['Ежедневная проверка — 2 минуты', 'Чистка запросов раз в 2–3 дня', 'Недельный разбор с ИИ и 1–2 изменения', 'Месячное решение о бюджете по окупаемости'],
    ai: 'Проведи недельный аудит: что изменилось за неделю, какие 1–2 изменения сделать сейчас (с наибольшим эффектом), и что проверить через 7 дней. План действий — в формате direct-plan.' },

  { id: 'scale', t: 'Масштабирование',
    body: () => P('Масштабируют только то, что <b>окупается</b>: цена покупки не выше допустимой на заметном числе покупок, а в «Доходах» — доход сверх обычного покрывает расход. Бюджет поднимают <b>ступенями</b> (+20–30 %) с паузой на обучение, а не вдвое за раз.')
      + P('Дальше — вширь: соседние кластеры семантики, новые аналоги, сети с обложкой, <b>ретаргетинг</b> на тех, кто был на странице книги (аудитории Метрики) — особенно к выходу продолжения или новой книги серии.')
      + P('<b>Когда урезать.</b> Приложение само каждые две недели сравнивает расход кампании с доходом от её покупок (доход с покупки — из «Экономики книги» или по продажам в «Доходах»; дни сбоя не считаются). Рубль рекламы возвращает меньше рубля — советует урезать на 30 %, меньше 75 копеек или потрачена цена трёх покупок без единой — вдвое. Покупка подорожала больше чем на 30 % вместе с ростом расхода — вернуть прежний расход. Окупается с запасом 30 % и покупок 10+ — можно добавить 20 %. Меньший расход — не провал: он достаётся самым заинтересованным читателям, и такая реклама может окупаться очень долго.'),
    data: (L) => liveBox(`${Object.values(L.d.links || {}).some(Boolean) ? 'Кампании связаны с «Доходами» — окупаемость смотрите в «Реклама» → «Мой таргет».' : 'Кампании не связаны с «Доходами» — без этого решение о масштабе принимается вслепую.'}${L.g30?.cpa != null ? ` Цена покупки за 30 дней — ${rub(L.g30.cpa, 0)}.` : ''}`),
    check: ['Окупаемость подтверждена в «Доходах»', 'Бюджет растёт ступенями +20–30 %', 'Есть план расширения: кластеры, аналоги, ретаргетинг'],
    ai: 'Можно ли масштабировать рекламу по моим данным? Если да — как именно (бюджет ступенями, новые кластеры, ретаргетинг), если нет — что мешает и что исправить сначала. Бюджет не меняй действиями — только рекомендации.' },
];

// Готовые задачи для ИИ — для регулярной работы
const AI_TASKS = [
  ['Недельный аудит', 'Проведи недельный аудит всех кампаний: что работает, что сливает деньги, 3 главных действия с наибольшим эффектом. План — в формате direct-plan.'],
  ['Найти утечки бюджета', 'Найди, куда утекает бюджет без результата: запросы, фразы, сети. Дай минус-слова и что остановить — в формате direct-plan.'],
  ['Новые фразы', 'По поисковым запросам и тропам книги предложи новые точные фразы по группам (действие keywords) и кросс-минусовку.'],
  ['Тексты объявлений', 'Предложи по 3 варианта объявлений для каждой группы с гипотезой теста. Списком, не действиями.'],
  ['Итоги теста', 'Подведи итоги теста: окупилось ли, что сработало, что нет, и план на следующие 2 недели.'],
];

function copyAi(task) { return sendToChat(packageText(app(), task), 'claude'); }

// Раскрытые блоки остаются раскрытыми после перерисовки (сохранили расчёт, отметили пункт)
const opened = {};
const keepOpen = (k, def) => (k in opened ? opened[k] : def);
document.addEventListener('toggle', (e) => { const k = e.target?.dataset?.keep; if (k) opened[k] = e.target.open; }, true);

// Разбор каждой кампании: что исправить, где подождать, что уже хорошо — со ссылкой на тему практикума
const ST = { fix: ['Улучшить', 'warnc'], wait: ['Подождать', 'muted'], info: ['На заметку', ''], ok: ['Хорошо', 'up'] };
// Разбор одной кампании — пункты «улучшить / подождать / на заметку / хорошо» с кнопками; показывается в самой кампании
export function auditItemsHtml(a, camp) {
  const L = live(a);
  const m = L.m?.counterId ? { ...L.m, main: goalsOf(L.m, camp).buy } : null;
  const start = addDays(L.t,-29), from = camp.start && camp.start>start && camp.start<=L.t ? camp.start : start;
  const spend = spendEvidence(L.stats,from,L.t,{today:L.t});
  const issue = m?.main?.length ? campaignGoalIssue(L.stats,camp,m,m.main[0],from,L.t,L.t,{skip:L.skip}) || (!spend.ready ? spend.reason : '') : '';
  const ready = !!m?.main?.length && (demo.on ? conversionEvidence(L.stats,L.t).ready && !missingConversionsDuringSpend(L.stats.daily,from,L.t,L.skip,camp.id) : !issue);
  const goalHs = ready && m ? goalHints({ campaigns: L.main.campaigns, keywords: L.stats.keywordGoalsReady ? L.main.keywords : [], kw: L.stats.kw, kwConv: L.stats.kwConv, daily: L.daily, conv: L.stats.conv, mrows: L.stats.mrows, m, today: L.t, skip: L.skip }) : [];
  const r = auditCampaign({ camp, main: L.main, stats: ready ? L.stats : { ...L.stats, conv: [], adDaily: [], queries: [] }, log: logOf(a), today: L.t, econ: { ...(L.d.econ || {}), perSale: royaltyPerSale(a.ctx().data.sales || [], L.t)?.perSale }, m, goalHs, skip: L.skip, goalsReady: ready, goalIssue: issue });
  return { r, html: `<p class="small muted">Справочный разбор. Рекламные изменения проверяются отдельно в предложениях кампании.</p><div class="list">${r.items.map((x) => `<div class="item"><div class="row between"><span><span class="small ${ST[x.status][1]}">● ${ST[x.status][0]} · ${esc(x.area)}</span><br><b>${esc(x.title)}</b></span>${x.act && ['counter'].includes(x.act.do) ? actBtn(x.act, x.actLabel || 'Применить', 'small-btn') : x.act ? `<button class="small-btn" data-act="dg.recommend" data-cid="${camp.id}">Проверить предложение</button>` : x.href ? `<a class="btn small-btn" href="${x.href}" target="_blank" rel="noopener" style="white-space:nowrap">${esc(x.hrefLabel || 'Открыть')} ↗</a>` : ''}</div>
      ${x.why ? `<div class="small">${esc(x.why)}</div>` : ''}${x.how ? `<div class="small muted">Как: ${esc(x.how)}</div>` : ''}
      ${x.lesson && MODULES.some((mm) => mm.id === x.lesson) ? `<div class="small"><button class="link l-why" data-act="l.lesson" data-k="${x.lesson}" title="${esc(MODULES.find((mm) => mm.id === x.lesson).t)}">Почему так →</button></div>` : ''}</div>`).join('')}</div>` };
}
// В Практикуме — коротко: где сколько улучшить, сам разбор — во вкладке кампании
function auditCard(a, L) {
  const camps = (L.main.campaigns || []).filter((x) => x.state !== 'ARCHIVED');
  if (!camps.length) return '';
  return `<div class="card"><h2>Разбор ваших кампаний</h2><div class="list">${camps.map((camp) => {
    const n = auditItemsHtml(a, camp).r.items.filter((x) => x.status === 'fix').length;
    return `<a class="item" href="#" data-act="l.task" data-to="/c/${camp.id}" data-tab="audit"><div class="row between"><b>${esc(camp.name)}</b><span class="small ${n ? 'warnc' : 'up'}">${n ? `улучшить: ${n}` : 'всё ровно'}</span></div></a>`;
  }).join('')}</div></div>`;
}
acts['l.aicamp'] = async (d) => { await copyAi(`Проведи глубокий разбор кампании «${d.name}»: структура, семантика, минус-слова, объявления, стратегия, покупки по целям, экономика. Что улучшить сейчас, что подождать и почему. Действия — в формате direct-plan.`); return false; };

function courseTab(a) {
  const L = live(a), prog = L.d.learn || {};
  const doneOf = (x) => (prog[x.id]?.c || []).length >= x.check.length;
  const done = MODULES.filter(doneOf).length, open = a.ui.lesson || MODULES.find((x) => !doneOf(x))?.id;
  return `${auditCard(a, L)}<div class="card"><div class="row between"><h2 style="margin:0">Темы практикума</h2><span class="small muted">внедрено ${done} из ${MODULES.length}</span></div>
    <div class="progress ${done === MODULES.length ? 'ok' : ''}"><i style="width:${(done / MODULES.length * 100).toFixed(1)}%"></i></div>
    <p class="small muted">Как ведут рекламу книг профессионально — и что это значит для ваших кампаний${demo.on ? ' (пока на примере)' : ''}. В каждой теме: разбор ваших данных, чек-лист внедрения и готовая задача для ИИ.</p>
    <div class="d-learn">${MODULES.map((x, i) => {
      const c = prog[x.id]?.c || [];
      return `<details${keepOpen('m' + x.id, x.id === open) ? ' open' : ''} data-lesson="${x.id}" data-keep="m${x.id}"><summary><span class="st-n">${doneOf(x) ? ic('check') : i + 1}</span><b>${x.t}</b><span class="small muted"> · ${c.length}/${x.check.length}</span></summary>
        <div class="small">${x.body(L)}</div>
        <div class="small">${x.data(L)}</div>
        <div class="l-check">${x.check.map((t, j) => `<label class="d-check small"><input type="checkbox" data-chg="l.chk" data-id="${x.id}" data-j="${j}"${c.includes(j) ? ' checked' : ''}> ${t}</label>`).join('')}</div>
        <div class="row dl-row"><button class="dl" data-act="l.ai" data-id="${x.id}">${ic('copy')} Разобрать с Claude</button></div></details>`;
    }).join('')}</div></div>
    <div class="card"><h2>Готовые задачи для ИИ</h2><p class="small muted">Скопирует все данные вместе с задачей и откроет Claude — вставьте и отправьте. Бесплатно, в вашем обычном чате.</p>
      <div class="row l-ai-tasks">${AI_TASKS.map(([t], i) => `<button data-act="l.aitask" data-i="${i}">${t}</button>`).join('')}</div></div>`;
}
changes['l.chk'] = async (v, el, on) => {
  const p = live(app()).d.learn || {}, id = el.dataset.id, j = Number(el.dataset.j);
  const c = new Set(p[id]?.c || []); if (on) c.add(j); else c.delete(j);
  await saveD({ learn: { ...p, [id]: { ...(p[id] || {}), c: [...c].sort() } } });
};
forms['l.econ'] = async (fd) => {
  const rev = N(fd.get('rev')), cr = N(fd.get('cr'));
  await saveD({ econ: { rev: rev > 0 ? rev : null, cr: cr > 0 ? cr : null } });
};
acts['l.ai'] = async (d) => { await copyAi(MODULES.find((x) => x.id === d.id).ai); return false; };
acts['l.aitask'] = async (d) => { await copyAi(AI_TASKS[Number(d.i)][1]); return false; };
acts['l.task'] = (d) => { if (d.tab) app().ui.cTab = d.tab; if (d.ltab) app().ui.lTab = d.ltab; app().ui.route = d.to; window.scrollTo(0, 0); };

// ---------- экран ----------
const TABS = [['now', 'Сейчас'], ['course', 'Практикум'], ['journal', 'Журнал решений'], ['setup', 'Подключение']];
export function learnView(a) {
  const c = a.ctx(), setupLeft = setupSteps(c).some((x) => !x.done);
  const tab = a.ui.lTab || (!c.settings.directToken && !demo.on ? 'setup' : 'now');
  return {
    html: `<div class="lg-tabs an-tabs">${TABS.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-act="l.tab" data-k="${k}">${t}${k === 'setup' && setupLeft ? ' <span class="l-dot"></span>' : ''}</button>`).join('')}</div>
    ${tab === 'setup' ? setupCard(c) : tab === 'course' ? courseTab(a) : tab === 'journal' ? experimentsView(a).html : nowTab(a)}`,
  };
}
acts['l.tab'] = (d) => { app().ui.lTab = d.k; };
// «Подробнее в уроке →» — открыть курс на нужном уроке
acts['l.lesson'] = (d) => { app().ui.lTab = 'course'; app().ui.lesson = d.k; opened['m' + d.k] = true; app().ui.route = '/learn'; window.scrollTo(0, 0); };
