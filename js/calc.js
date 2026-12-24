// Все расчёты приложения. Чистые функции: без интерфейса и без базы данных.
// Даты везде — строки ISO «ГГГГ-ММ-ДД», месяцы — «ГГГГ-ММ».

export const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const DAY = 86400000;

// ---------- даты ----------
const toMs = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const toISO = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso, n) => toISO(toMs(iso) + n * DAY);
export const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY); // b − a
export const countDays = (a, b) => diffDays(a, b) + 1; // включительно
export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export const monthKey = (iso) => iso.slice(0, 7);
export function daysInMonth(key) { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export const monthStart = (key) => key + '-01';
export const monthEnd = (key) => `${key}-${String(daysInMonth(key)).padStart(2, '0')}`;
export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export function monthsBetween(a, b) { const out = []; for (let k = a; k <= b; k = addMonths(k, 1)) out.push(k); return out; }
export function weekStart(iso) { // понедельник
  const dow = (new Date(toMs(iso)).getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}
export function todayISO(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return p; // ГГГГ-ММ-ДД
}

// ---------- ключ строки продаж (против дублей при повторном импорте) ----------
export function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
export const bookIdFor = (title) => 'b' + hashStr(title.trim().toLowerCase());
export function saleId(s) {
  return `${s.date}_${hashStr(s.book.trim().toLowerCase())}_${s.kind === 'sub' ? 'p' : 's'}_${Math.round(s.price * 100)}`;
}

// ---------- ряды по дням ----------
export function firstKnownDate(sales, legacyDays = []) {
  let min = null;
  for (const s of sales) if (!min || s.date < min) min = s.date;
  for (const d of legacyDays) if (d.income != null && (!min || d.date < min)) min = d.date;
  return min;
}
export function lastSaleDate(sales) {
  let max = null;
  for (const s of sales) if (!max || s.date > max) max = s.date;
  return max;
}

// Доход по каждому дню периода. Если bookId задан — только по этой книге.
// До первой даты выгрузки Литнета берём старый трекер (dohody), только для «всех книг».
export function incomeSeries(sales, legacyDays, from, to, bookId = null) {
  const sMap = {};
  for (const s of sales) {
    if (s.date < from || s.date > to) continue;
    if (bookId && s.bookId !== bookId) continue;
    const e = (sMap[s.date] ||= { royalty: 0, gross: 0, qty: 0, saleQty: 0, subQty: 0, saleRoyalty: 0, subRoyalty: 0 });
    e.royalty += s.royalty;
    e.gross += s.price * s.qty;
    e.qty += s.qty;
    if (s.kind === 'sub') { e.subQty += s.qty; e.subRoyalty += s.royalty; } else { e.saleQty += s.qty; e.saleRoyalty += s.royalty; }
  }
  const firstSale = sales.length ? firstKnownDate(sales, []) : null;
  const legacy = {};
  if (!bookId) for (const d of legacyDays) if (d.income != null) legacy[d.date] = d.income;
  const firstKnown = bookId ? firstSale : firstKnownDate(sales, legacyDays);
  return eachDay(from, to).map((date) => {
    const e = sMap[date];
    const useLegacy = !e && legacy[date] != null && (!firstSale || date < firstSale);
    return {
      date,
      royalty: r2(e ? e.royalty : useLegacy ? legacy[date] : 0),
      gross: r2(e ? e.gross : useLegacy ? legacy[date] / 0.7 : 0),
      qty: e ? e.qty : 0,
      saleQty: e ? e.saleQty : 0,
      subQty: e ? e.subQty : 0,
      saleRoyalty: r2(e ? e.saleRoyalty : 0),
      subRoyalty: r2(e ? e.subRoyalty : 0),
      known: firstKnown != null && date >= firstKnown,
    };
  });
}

export function sumSeries(series, field = 'royalty') {
  return r2(series.reduce((a, x) => a + x[field], 0));
}
export function avgSeries(series, field = 'royalty', knownOnly = true) {
  const arr = knownOnly ? series.filter((x) => x.known) : series;
  if (!arr.length) return null;
  return r2(arr.reduce((a, x) => a + x[field], 0) / arr.length);
}
// Скользящее среднее за w дней (в начале ряда — по доступным дням)
export function observedMovingAverage(series,w=7) {
  return series.map((_,i)=>{
    const known=series.slice(Math.max(0,i-w+1),i+1).filter(d=>d.known&&Number.isFinite(d.royalty));
    return known.length?known.reduce((sum,d)=>sum+d.royalty,0)/known.length:null;
  });
}
export function movingAverage(values, w = 7) {
  return values.map((_, i) => {
    const s = Math.max(0, i - w + 1);
    const slice = values.slice(s, i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

export function groupSeries(series, keyFn) {
  const map = new Map();
  for (const x of series) {
    const k = keyFn(x.date);
    const g = map.get(k) || { key: k, from: x.date, to: x.date, royalty: 0, gross: 0, qty: 0, saleQty: 0, subQty: 0, days: 0 };
    g.to = x.date; g.royalty += x.royalty; g.gross += x.gross; g.qty += x.qty;
    g.saleQty += x.saleQty; g.subQty += x.subQty; g.days += 1;
    map.set(k, g);
  }
  return [...map.values()].map((g) => ({ ...g, royalty: r2(g.royalty), gross: r2(g.gross), avgPerDay: r2(g.royalty / g.days) }));
}
export const byWeek = (series) => groupSeries(series, weekStart);
export const byMonth = (series) => groupSeries(series, monthKey);

// Разбивка по книгам за период
export function booksBreakdown(sales, from, to) {
  const m = new Map();
  for (const s of sales) {
    if (s.date < from || s.date > to) continue;
    const e = m.get(s.bookId) || { bookId: s.bookId, title: s.book, royalty: 0, qty: 0, saleRoyalty: 0, subRoyalty: 0, saleQty: 0, subQty: 0 };
    e.royalty += s.royalty; e.qty += s.qty;
    if (s.kind === 'sub') { e.subRoyalty += s.royalty; e.subQty += s.qty; } else { e.saleRoyalty += s.royalty; e.saleQty += s.qty; }
    m.set(s.bookId, e);
  }
  const arr = [...m.values()].map((e) => ({ ...e, royalty: r2(e.royalty), saleRoyalty: r2(e.saleRoyalty), subRoyalty: r2(e.subRoyalty) }));
  const total = arr.reduce((a, e) => a + e.royalty, 0);
  return arr.map((e) => ({ ...e, share: total ? e.royalty / total : 0 })).sort((a, b) => b.royalty - a.royalty);
}

// Книга за календарный месяц: доход, продажи/подписки, в день, сравнение с тем же сроком прошлого месяца, доход по дням.
// Месяц, который ещё идёт, считается по последний день с данными (dataEnd).
export function bookMonthStats(sales, bookId, key, dataEnd, today = null) {
  const from = monthStart(key), end = monthEnd(key) < dataEnd ? monthEnd(key) : dataEnd;
  if (end < from) return null;
  const ser = incomeSeries(sales, [], from, end, bookId);
  const royalty = sumSeries(ser);
  const saleQty = ser.reduce((a, x) => a + x.saleQty, 0), subQty = ser.reduce((a, x) => a + x.subQty, 0);
  const n = countDays(from, end);
  const pk = addMonths(key, -1);
  const pEnd = addDays(monthStart(pk), Math.min(n, daysInMonth(pk)) - 1);
  const prevSame = sumSeries(incomeSeries(sales, [], monthStart(pk), pEnd, bookId));
  const prevAny = sales.some((x) => x.bookId === bookId && x.date >= monthStart(pk) && x.date <= monthEnd(pk));
  let comparablePrev = prevAny ? prevSame : null, comparableDelta = prevAny && prevSame ? royalty / prevSame - 1 : null;
  if (today) {
    const closedEnd = end < today ? end : addDays(today,-1);
    const n0 = Math.max(0,Math.min(countDays(from,closedEnd),daysInMonth(pk)));
    const ranges = n0 ? [from,monthStart(pk)].map(start=>eachDay(start,addDays(start,n0-1))) : [];
    // Учитываем наличие записей по источникам, а не угадываем отсутствие продаж.
    const obs=salesObservation(sales.filter(s=>s.bookId===bookId),[],today);
    const has=(dates)=>obs.sources.length&&obs.sources.every(src=>dates.every(d=>src.days.has(d)));
    const matched=ranges.length>0&&ranges.every(has);
    const calc=dates=>sumSeries(incomeSeries(sales,[],dates[0],dates.at(-1),bookId));
    comparablePrev=matched?calc(ranges[1]):null;
    comparableDelta=matched&&comparablePrev>0?calc(ranges[0])/comparablePrev-1:null;
  }
  return {
    month: key, from, to: end, days: n, partial: end < monthEnd(key),
    royalty, saleQty, subQty, qty: saleQty + subQty, avgPerDay: r2(royalty / n),
    prevSame: comparablePrev, vsPrev: comparableDelta,
    daily: ser.map((x) => ({ date: x.date, royalty: x.royalty })),
  };
}

// Подробная аналитика книги за месяц: всё, что видно по продажам, событиям, ценам и рекламе.
// ctx: { sales, days, campaigns, reports, dataEnd, today, baseDays }
export function bookInsights(book, key, ctx) {
  const m = bookMonthStats(ctx.sales, book.id, key, ctx.dataEnd, ctx.today);
  if (!m) return null;
  const known = m.daily;
  const best = known.reduce((a, x) => (x.royalty > (a?.royalty || 0) ? x : a), null);
  const ser = incomeSeries(ctx.sales, [], m.from, m.to, book.id);
  const activeDays = ser.filter((x) => x.qty > 0).length;
  // дни недели — по последним 8 неделям до конца периода (за месяц слишком мало точек)
  const wFrom = addDays(m.to, -55);
  const wser = incomeSeries(ctx.sales, [], wFrom, m.to, book.id).filter((x) => x.known);
  const wd = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
  for (const x of wser) { const d = new Date(x.date + 'T00:00:00Z').getUTCDay(); wd[d].sum += x.royalty; wd[d].n++; }
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: d, avg: wd[d].n ? r2(wd[d].sum / wd[d].n) : null }));
  // цены, действовавшие в месяце: средний доход в день и продажи при каждой цене
  const hist = [...(book.priceHistory || [])].sort((a, b) => a.from.localeCompare(b.from));
  const prices = [];
  hist.forEach((p, i) => {
    const pEnd = hist[i + 1] ? addDays(hist[i + 1].from, -1) : m.to;
    const from = p.from > m.from ? p.from : m.from, to = pEnd < m.to ? pEnd : m.to;
    if (to < from) return;
    const ps = incomeSeries(ctx.sales, [], from, to, book.id);
    const n = countDays(from, to);
    prices.push({ price: p.price, from, to, days: n, royalty: sumSeries(ps), avgPerDay: r2(sumSeries(ps) / n), saleQty: ps.reduce((a, x) => a + x.saleQty, 0), subQty: ps.reduce((a, x) => a + x.subQty, 0) });
  });
  const ch = chapterEffect(ctx.sales, ctx.days || [], [book], m.from, m.to)[0];
  // прочие события месяца (скидки, акции, конкурсы, заметки…) по этой книге или без книги — с доходом книги в тот день
  const dayRoy = new Map(m.daily.map((d) => [d.date, d.royalty]));
  const events = [];
  for (const d of ctx.days || []) {
    if (d.date < m.from || d.date > monthEnd(key)) continue;
    for (const e of d.events || []) if (e.type !== 'chapter' && (!e.bookId || e.bookId === book.id)) events.push({ date: d.date, type: e.type, text: e.text || '', royalty: dayRoy.has(d.date) ? dayRoy.get(d.date) : null });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  // реклама, которая шла в этом месяце на эту книгу или на все книги
  const period = { from: m.from, to: m.to };
  const ads = (ctx.campaigns || []).filter((k) => !k.oneOff && k.start && k.start <= m.to && (!k.end || k.end >= m.from) && (k.scope === 'all' || !k.bookId || k.bookId === book.id))
    .map((k) => {
      const met = campaignMetrics(k, { ...ctx, legacyDays: [], period });
      const has = met.status !== 'planned';
      return { id: k.id, name: k.name, allBooks: k.scope === 'all' || !k.bookId, days: has ? met.days : 0, spend: has ? met.spendTotal : 0, returned: has && met.uplift != null ? r2(met.uplift * met.days) : null, payback: has ? met.payback : null };
    });
  const all = incomeSeries(ctx.sales, [], ctx.firstDate || m.from, ctx.dataEnd, book.id);
  const months = byMonth(all).filter((g) => g.qty > 0);
  const years = {};
  for (const g of months) { const y = g.key.slice(0, 4); const e = (years[y] ||= { year: y, royalty: 0, saleQty: 0, subQty: 0 }); e.royalty += g.royalty; e.saleQty += g.saleQty; e.subQty += g.subQty; }
  return {
    ...m, best: best && best.royalty > 0 ? best : null, activeDays, perUnit: m.qty ? r2(m.royalty / m.qty) : null,
    weekdays, weekFrom: wFrom, prices, chapters: ch && ch.chapterDays ? ch : null, events, ads: ads.filter((k) => k.days > 0),
    history: months.reverse(), years: Object.values(years).map((y) => ({ ...y, royalty: r2(y.royalty) })).sort((a, b) => b.year.localeCompare(a.year)),
    allTime: { royalty: r2(months.reduce((a, g) => a + g.royalty, 0)), qty: months.reduce((a, g) => a + g.saleQty + g.subQty, 0) },
  };
}

// ---------- главный экран ----------
// ---------- сбои «не от меня» (реклама не крутится, площадка лежит…) ----------
// Дни с событием «Сбой» не портят средние, базу для рекламы и прогноз месяца; потеря — от обычного уровня до сбоя.
export const outageSet = (days = []) => new Set(days.filter((d) => (d.events || []).some((e) => e.type === 'outage')).map((d) => d.date));
export function outageLoss(sales, legacyDays, date, outages = new Set(), n = 14) {
  const prev = incomeSeries(sales, legacyDays, addDays(date, -60), addDays(date, -1)).filter((x) => x.known && !outages.has(x.date)).slice(-n);
  if (prev.length < 3) return null;
  const expected = prev.reduce((a, x) => a + x.royalty, 0) / prev.length;
  const fact = incomeSeries(sales, legacyDays, date, date)[0]?.royalty || 0;
  return { expected: r2(expected), fact: r2(fact), loss: r2(Math.max(0, expected - fact)) };
}
// сбои месяца по dataEnd: сколько дней уже было, сколько на них заработано и недополучено,
// и сколько дней сбоя уже отмечено впереди (до конца месяца)
export function monthOutages(sales, legacyDays, dataEnd, outages = new Set()) {
  const mk = monthKey(dataEnd), list = [...outages].filter((d) => d.startsWith(mk) && d <= dataEnd).sort();
  const ahead = [...outages].filter((d) => d.startsWith(mk) && d > dataEnd).length;
  let fact = 0, loss = 0, unknown = 0;
  for (const d of list) {
    const l = outageLoss(sales, legacyDays, d, outages);
    // заработанное в день сбоя считаем всегда — иначе обычный темп получается завышенным
    if (!l) unknown++;
    fact += l ? l.fact : incomeSeries(sales, legacyDays, d, d)[0]?.royalty || 0;
    loss += l?.loss ?? 0;
  }
  return { days: list.length, dates: list, fact: r2(fact), loss: r2(loss), ahead, unknown };
}
export function dashboardStats(sales, legacyDays, today, outages = new Set()) {
  const last = lastSaleDate(sales);
  const dataEnd = last && last < today ? last : today;
  const dayOf = (d) => incomeSeries(sales, legacyDays, d, d)[0];
  // среднее за 7 обычных дней (дни сбоя пропускаем)
  const avg7 = avgSeries(incomeSeries(sales, legacyDays, addDays(dataEnd, -30), dataEnd).filter((x) => !outages.has(x.date)).slice(-7), 'royalty', false);
  const mk = monthKey(dataEnd);
  const dom = Number(dataEnd.slice(8, 10));
  const mtd = sumSeries(incomeSeries(sales, legacyDays, monthStart(mk), dataEnd));
  const prevKey = addMonths(mk, -1);
  const prevSame = sumSeries(incomeSeries(sales, legacyDays, monthStart(prevKey), addDays(monthStart(prevKey), Math.min(dom, daysInMonth(prevKey)) - 1)));
  const prevTotal = sumSeries(incomeSeries(sales, legacyDays, monthStart(prevKey), monthEnd(prevKey)));
  return {
    today: dayOf(today).royalty,
    todayHasData: today <= dataEnd,
    dataEnd, avg7, mtd, prevSame, prevTotal,
    vsPrev: prevSame ? mtd / prevSame - 1 : null,
    forecast: dom ? paceForecast(mtd, dom, daysInMonth(mk), monthOutages(sales, legacyDays, dataEnd, outages)) : null,
  };
}
// Даты записей не доказывают, что за остальные дни источник прислал полный отчет.
// Для главной показываем покрытие фактически учтённых данных, не превращая отсутствие строк в ноль.
export function salesObservation(sales = [], legacyDays = [], today) {
  const sources = new Map(), days = new Set();
  for (const row of sales) {
    if (!row.date || row.date > today) continue;
    const label = String(row.platform || 'Литнет').trim() || 'Литнет';
    const key = label.toLowerCase();
    const item = sources.get(key) || { name: key === 'литнет' ? 'Литнет' : key === 'литгород' ? 'Литгород' : label, first: row.date, last: row.date, days: new Set() };
    if (row.date < item.first) item.first = row.date;
    if (row.date > item.last) item.last = row.date;
    item.days.add(row.date); sources.set(key, item); days.add(row.date);
  }
  const firstSale = [...sources.values()].map(s=>s.first).sort()[0];
  for (const row of legacyDays) if (row.date <= today && row.income != null && (!firstSale || row.date < firstSale)) {
    days.add(row.date);
  }
  const dates = [...days].sort();
  return { first: dates[0] || null, last: dates.at(-1) || null, days, sources: [...sources.values()].sort((a,b)=>a.name.localeCompare(b.name,'ru')) };
}
export function observedDashboardStats(sales, legacyDays, today, outages = new Set()) {
  const own = salesObservation(sales, legacyDays, today);
  const closed = addDays(today,-1), mk = monthKey(today), pk = addMonths(mk,-1);
  const weekFrom = addDays(today,-7);
  const week = incomeSeries(sales, legacyDays, weekFrom, closed).filter(x=>own.days.has(x.date)&&!outages.has(x.date));
  const mtd = [...own.days].some(d=>d>=monthStart(mk)&&d<=today) ? sumSeries(incomeSeries(sales, legacyDays, monthStart(mk), today)) : null;
  // Сопоставляем лишь одни и те же закрытые календарные дни, в т.ч. на стыках месяцев разной длины.
  const comparableDays = Math.min(Number(today.slice(8,10))-1, daysInMonth(pk));
  const periods = comparableDays ? [mk,pk].map(k=>({from:monthStart(k),to:addDays(monthStart(k),comparableDays-1)})) : [];
  const sum = p=>[...own.days].some(d=>d>=p.from&&d<=p.to)?sumSeries(incomeSeries(sales,legacyDays,p.from,p.to)):null;
  const currentComparable = periods.length ? sum(periods[0]) : null;
  const prevSame = periods.length ? sum(periods[1]) : null;
  // Если площадка начала учитываться после одного из периодов, меняется состав источников.
  // Без явного отчёта о нулевых днях % показываем только для непрерывных наблюдаемых рядов.
  const matched = periods.length>0&&own.sources.length>0&&own.sources.every(src=>periods.every(p=>eachDay(p.from,p.to).every(d=>src.days.has(d))));
  const prevTotal = sum({from:monthStart(pk),to:monthEnd(pk)});
  const weekMatched = own.sources.length>0&&own.sources.every(src=>eachDay(weekFrom,closed).every(d=>src.days.has(d)));
  const avg7 = week.length?r2(week.reduce((v,x)=>v+x.royalty,0)/week.length):null;
  const futureDays = daysInMonth(mk)-Number(today.slice(8,10));
  const forecast = weekMatched&&week.length===7&&mtd!=null&&futureDays>0 ? r2(mtd+avg7*futureDays) : null;
  return { ...own, dataEnd:own.last, mtd, prevTotal, prevSame, currentComparable,
    comparableDays, matched, vsPrev:matched&&prevSame>0?currentComparable/prevSame-1:null,
    avg7, forecast,
    avg7Days:week.length, weekFrom, closed, todayRoyalty:own.days.has(today)?sumSeries(incomeSeries(sales,legacyDays,today,today)):null };
}

// прогноз месяца: то, что уже заработано (вместе с провалом в дни сбоя), + остаток месяца по обычному темпу;
// дни сбоя, отмеченные впереди, — по темпу сбоя (если сбоев ещё не было — треть обычного)
export function paceForecast(fact, dom, dim, out = null) {
  const n = dom - (out?.days || 0), normal = fact - (out?.fact || 0);
  if (n <= 0) return r2((fact / dom) * dim);
  const pace = normal / n, rem = dim - dom, ahead = Math.min(rem, out?.ahead || 0);
  const outPace = out?.days ? out.fact / out.days : pace * 0.3;
  return r2(fact + pace * (rem - ahead) + outPace * ahead);
}

// История цены сделки и цена на витрине — разные вещи: акции и подписки меняют цену сделки.
export function bookPlatformObservations(book, sales = [], today) {
  const map = new Map();
  for (const row of sales) {
    if(row.bookId!==book.id||!row.date||row.date>today)continue;
    const label=String(row.platform||'Литнет').trim()||'Литнет', key=label.toLowerCase();
    let x=map.get(key);
    if(!x||row.date>x.lastSale)x={platform:label,lastSale:row.date,prices:new Set()};
    if(row.date===x.lastSale&&Number.isFinite(row.price)&&row.price>=0)x.prices.add(row.price);
    map.set(key,x);
  }
  const catalogs={...(book.platformMeta||{})};
  if(book.platformMetaLitnet)catalogs['Литнет']=book.platformMetaLitnet;
  if(book.platformMetaLitgorod)catalogs['Литгород']=book.platformMetaLitgorod;
  for(const [key,record] of Object.entries(catalogs)) {
    if(!record||typeof record.checkedAt!=='string'||!/^\d{4}-\d{2}-\d{2}/.test(record.checkedAt)||record.checkedAt.slice(0,10)>today)continue;
    const id=key.trim().toLowerCase(), x=map.get(id)||{platform:key,lastSale:null,prices:new Set()};
    x.catalog={checkedAt:record.checkedAt,source:record.source||null,price:Number.isFinite(record.price)&&record.price>=0?record.price:null,status:record.status||null};
    map.set(id,x);
  }
  return [...map.values()].map(x=>({...x,prices:[...x.prices].sort((a,b)=>a-b)})).sort((a,b)=>a.platform.localeCompare(b.platform,'ru'));
}

// ---------- цены книг ----------
export function priceAt(book, date) {
  const h = [...(book.priceHistory || [])].sort((a, b) => a.from.localeCompare(b.from));
  let p = null;
  for (const x of h) if (x.from <= date) p = x.price;
  return p;
}
// Предложение истории цен из продаж: цена «продажи» за день = максимальная цена в строках дня.
// Изменением считается цена, продержавшаяся ≥2 наблюдаемых дней подряд (или последняя).
export function inferPriceChanges(sales, bookId) {
  const perDay = {};
  for (const s of sales) {
    if (s.bookId !== bookId || s.kind === 'sub') continue;
    perDay[s.date] = Math.max(perDay[s.date] || 0, s.price);
  }
  const days = Object.keys(perDay).sort();
  const out = [];
  let cur = null;
  days.forEach((d, i) => {
    const p = perDay[d];
    if (p === cur) return;
    const stable = i === days.length - 1 || perDay[days[i + 1]] === p;
    if (!stable && cur !== null) return;
    out.push({ from: d, price: p });
    cur = p;
  });
  return out;
}

// ---------- расходы на рекламу ----------
// Расход кампании по дням. Где есть фактический расход из отчётов таргетологов — он (неделя делится по дням поровну),
// иначе бюджет ÷ число дней кампании. Только дни не позже cap («сегодня»): будущие дни ещё не потрачены.
export const budgetPerDay = (c) => (c.budget && c.start && c.end && c.end >= c.start ? Number(c.budget) / countDays(c.start, c.end) : 0);
export function campaignDailySpend(c, reports, cap = null) {
  const out = {};
  const covered = new Set(), exact = new Set();
  const ordered=[...reports].sort((a,b)=>Number(b.src==='direct'&&!!b.dailySpend)-Number(a.src==='direct'&&!!a.dailySpend));
  for (const r of ordered) {
    if (r.campaignId !== c.id || !r.start || !r.end || r.spend == null || r.spend === '') continue;
    if (cap && r.start > cap) continue;
    // отчёт, конец которого ещё в будущем, — его сумма за уже прошедшие дни
    const e = cap && r.end > cap ? cap : r.end;
    if (r.src === 'direct' && r.dailySpend && typeof r.dailySpend === 'object') {
      for (const d of eachDay(r.start, e)) {
        if(exact.has(d))continue;
        out[d] = Number(r.dailySpend[d]) || 0;
        exact.add(d);covered.add(d);
      }
      continue;
    }
    const n = countDays(r.start, e);
    if (n <= 0) continue;
    for (const d of eachDay(r.start, e)) { if(exact.has(d))continue;out[d] = (out[d] || 0) + Number(r.spend) / n; covered.add(d); }
  }
  const per = c.src==='direct' ? 0 : budgetPerDay(c);
  if (per) {
    const last = cap && cap < c.end ? cap : c.end;
    if (last >= c.start) for (const d of eachDay(c.start, last)) if (!covered.has(d)) out[d] = (out[d] || 0) + per;
  }
  return out;
}

// Расход одной кампании по календарным месяцам (сумма расходов по дням)
// Existing overlapping reports need review; exact daily Direct amounts take priority.
export function directSpendConflicts(campaigns=[],reports=[],from='',to='9999-12-31'){
 const ids=new Set(campaigns.map(c=>c.id)), rows=reports.filter(r=>ids.has(r.campaignId)&&r.start<=to&&r.end>=from);
 return rows.filter(r=>r.src==='direct'&&rows.some(x=>x!==r&&x.campaignId===r.campaignId&&x.start<=r.end&&x.end>=r.start&&x.start<=to&&x.end>=from));
}
export function campaignSpendByMonth(c, reports, cap = null) {
  const out = {};
  for (const [d, v] of Object.entries(campaignDailySpend(c, reports, cap))) { const k = monthKey(d); out[k] = (out[k] || 0) + v; }
  for (const k of Object.keys(out)) out[k] = r2(out[k]);
  return out;
}
const chOf = (c) => (c.channel === 'litnet' ? 'litnet' : c.channel === 'own' ? 'own' : 'other');

// Расход по месяцам и каналам: {месяц: {litnet, own, other}}.
// Для «Литнет платит» ручной ввод в months[месяц].litnetSpend перекрывает расчёт.
export function spendByMonthChannel(campaigns, reports, months = {}, cap = null) {
  const out = {};
  for (const c of campaigns) {
    const sp = campaignSpendByMonth(c, reports, cap);
    for (const [k, v] of Object.entries(sp)) { const e = (out[k] ||= { litnet: 0, own: 0, other: 0 }); e[chOf(c)] += v; }
  }
  for (const [k, m] of Object.entries(months)) {
    if (m && m.litnetSpend !== undefined && m.litnetSpend !== null && m.litnetSpend !== '') {
      (out[k] ||= { litnet: 0, own: 0, other: 0 }).litnet = Number(m.litnetSpend);
    }
  }
  for (const e of Object.values(out)) { e.litnet = r2(e.litnet); e.own = r2(e.own); e.other = r2(e.other); }
  return out;
}

// К расчетному расходу месяца добавляем происхождение данных, не изменяя бухгалтерские суммы.
export function monthSpendEvidence(key, campaigns = [], reports = [], months = {}, today) {
  const end = today && today < monthEnd(key) ? today : monthEnd(key);
  const from = monthStart(key), result = { reported:0, estimated:0, manual:0, missingDirectDays:0 };
  if (end < from) return result;
  const override = months[key]?.litnetSpend;
  const manualLitnet = override != null && override !== '';
  if (manualLitnet) result.manual += Number(override)||0;
  result.manual += Number(months[key]?.extraAdSpend)||0;
  for (const c of campaigns) {
    if (manualLitnet && c.channel==='litnet') continue;
    const daily = campaignDailySpend(c,reports,end);
    const validReports = reports.filter(r=>r.campaignId===c.id&&r.start&&r.end&&r.spend!=null&&r.spend!==''&&Number.isFinite(Number(r.spend)));
    if (c.src==='direct'&&c.start) {
      const first = c.start > from ? c.start : from, last = c.end && c.end < end ? c.end : end;
      result.missingDirectDays += eachDay(first,last).filter(d=>!validReports.some(r=>d>=r.start&&d<=r.end)).length;
    }
    for (const [d,v] of Object.entries(daily)) {
      if(d<from||d>end)continue;
      if(validReports.some(r=>d>=r.start&&d<=r.end)) result.reported+=v;
      else if(c.oneOff) result.manual+=v;
      else result.estimated+=v;
    }
  }
  for(const name of ['reported','estimated','manual'])result[name]=r2(result[name]);
  return result;
}

// Прогноз расхода текущего месяца: уже потрачено (по сегодня) + оставшиеся дни кампаний в этом месяце по плану
export function monthSpendForecast(campaigns, reports, today) {
  const mk = monthKey(today), end = monthEnd(mk);
  const out = { month: mk, litnet: 0, own: 0, other: 0 };
  for (const c of campaigns) {
    let v = campaignSpendByMonth(c, reports, today)[mk] || 0;
    const per = budgetPerDay(c);
    if (per && c.end > today) {
      const from = addDays(today, 1) > c.start ? addDays(today, 1) : c.start;
      const to = c.end < end ? c.end : end;
      if (to >= from) v += per * countDays(from, to);
    }
    out[chOf(c)] += v;
  }
  out.litnet = r2(out.litnet); out.own = r2(out.own); out.other = r2(out.other);
  out.total = r2(out.litnet + out.own + out.other);
  return out;
}

// ---------- скидка «Литнет платит» (по оферте) ----------
// Приоритетные показы в виджетах Литнета: за каждые полные step ₽ рекламы, потраченных за месяц,
// дают perRub показов за каждый рубль этого блока. Начисляются в следующем месяце.
export function widgetShows(spend, step = 20000, perRub = 2) {
  const v = Math.max(0, Number(spend) || 0), st = Number(step) || 20000, pr = Number(perRub) || 2;
  const blocks = Math.floor(v / st);
  return { blocks, shows: blocks * st * pr, toNext: r2(st - (v - blocks * st)), nextShows: (blocks + 1) * st * pr };
}
// Программа приоритетных показов Литнета: показы на месяц T считаются по рекламе «Литнет платит»,
// реально открученной с 26-го числа (T−2) по 25-е (T−1). Заявку подают через форму до 25-го (T−1), 19:00 МСК.
export function widgetProgram({ campaigns = [], reports = [], today, settings = {}, months = [] }) {
  const st = Number(settings.widgetStep) || 20000, pr = Number(settings.widgetPerRub) || 2;
  const mk = monthKey(today), day = Number(today.slice(8, 10));
  const lit = campaigns.filter((c) => chOf(c) === 'litnet');
  const applied = (m) => !!(months.find((x) => x.id === m) || {}).widgetApplied;
  // бонусные показы месяца (например, приветственные разовые) — вносятся вручную
  const bonusOf = (m) => { const x = months.find((y) => y.id === m) || {}; return { bonus: Number(x.widgetBonus) || 0, bonusNote: x.widgetBonusNote || '' }; };
  const one = (T) => {
    const from = addMonths(T, -2) + '-26', to = addMonths(T, -1) + '-25', cap = to < today ? to : today;
    let spent = 0, plan = 0;
    for (const c of lit) {
      const d = campaignDailySpend(c, reports, today);
      for (const [k, v] of Object.entries(d)) if (k >= from && k <= cap) spent += v;
      // оставшиеся дни периода — по плану кампании
      const per = budgetPerDay(c);
      if (per && to > today && c.end > today) {
        const f = addDays(today, 1) > c.start ? addDays(today, 1) : c.start, t = c.end < to ? c.end : to;
        if (t >= f) plan += per * countDays(f, t);
      }
    }
    spent = r2(spent); plan = r2(plan);
    const w = widgetShows(spent, st, pr), wf = widgetShows(spent + plan, st, pr);
    const deadline = to, openFrom = addMonths(T, -1) + '-15';
    return { month: T, from, to, spent, forecast: r2(spent + plan), shows: w.shows, blocks: w.blocks, toNext: w.toNext, nextShows: w.nextShows, forecastShows: wf.shows,
      deadline, open: today >= openFrom && today <= deadline, closed: today > deadline, applied: applied(T), step: st, perRub: pr, ...bonusOf(T), total: w.shows + bonusOf(T).bonus };
  };
  // следующий месяц, на который ещё идёт приём заявок (до 25-го включительно), и текущий — показы уже начислены
  const next = day <= 25 ? addMonths(mk, 1) : addMonths(mk, 2);
  return { next: one(next), current: one(mk) };
}
export const DISCOUNT_NOTE = 'Скидка «Литнет платит» не уменьшает оплату рекламы — она уменьшает комиссию Литнета с продаж этого месяца и приходит в следующей выплате.';
// used: {месяц: использованный бюджет} — сколько рекламы открутилось за месяц (текущий месяц — прогноз).
// Скидка(м) = (использовано(м) − скидка(м−1)) × pct, только если использовано(м) ≥ порога;
// не больше комиссии Литнета за месяц минус 1 ₽ (caps: {месяц: комиссия} — по закрытым месяцам).
// Скидка предыдущего месяца — подтверждённая сумма, если введена, иначе рассчитанная.
// Скидка уменьшает комиссию Литнета с продаж этого месяца и приходит в выплате следующего месяца.
// Статус: «ожидается» (посчитана приложением) или «подтверждена» (сумма из отчёта Литнета).
// Скидка считается автоматически и сразу идёт в чистый доход (applied); сумма из отчёта Литнета, если её когда-то ввели, заменяет расчёт.
// payments — оплаты таргетологам, для справки.
// confirmed: {месяц: {amount?}}
// Текущий (незакрытый) месяц forecastMonth: порог проверяется по прогнозу на весь месяц (used), а в чистый и выплату идёт
// скидка на сегодня = (использовано на сегодня − скидка прошлого месяца) × pct, не больше комиссии Литнета на сегодня минус 1 ₽
// (toDate: {used, fee}); прогноз скидки на весь месяц — отдельно (forecastDiscount), в чистый не входит.
export function litnetDiscounts(used, { threshold = 10000, pct = 0.2, forecastMonth = null, payments = {}, caps = {}, toDate = null } = {}, confirmed = {}) {
  const keys = [...new Set([...Object.keys(used), ...Object.keys(confirmed), ...Object.keys(payments)])].sort();
  const out = {};
  if (!keys.length) return out;
  for (const k of monthsBetween(keys[0], keys[keys.length - 1])) {
    const spend = used[k] || 0;
    const prev = out[addMonths(k, -1)]?.discount || 0;
    const ok = spend >= threshold;
    const raw = ok ? r2(Math.max(0, (spend - prev) * pct)) : 0;
    const fee = caps[k] != null ? r2(caps[k]) : null;
    const cap = fee != null ? Math.max(0, r2(fee - 1)) : null;
    const expected = cap != null && raw > cap ? cap : raw;
    const conf = confirmed[k];
    const isConf = !!conf;
    const confirmedAmount = isConf && conf.amount != null && conf.amount !== '' ? r2(Number(conf.amount)) : null;
    const isCur = k === forecastMonth;
    let discount = confirmedAmount != null ? confirmedAmount : expected;
    let forecastDiscount = null, usedToDate = null;
    if (isCur && confirmedAmount == null) {
      // на сегодня: от уже открутившегося бюджета, предел — комиссия на сегодня
      forecastDiscount = expected;
      usedToDate = r2(toDate?.used || 0);
      const now = ok ? r2(Math.max(0, (usedToDate - prev) * pct)) : 0;
      const capNow = toDate && toDate.fee != null ? Math.max(0, r2(toDate.fee - 1)) : null;
      discount = capNow != null && now > capNow ? capNow : now;
    }
    out[k] = {
      month: k, spend, paid: payments[k] || 0, forecast: isCur, usedToDate, forecastDiscount, prevDiscount: prev,
      qualified: ok, fee, capped: expected < raw, expected, confirmedAmount, discount,
      status: isConf ? 'confirmed' : 'expected',
      applied: discount, // считается автоматически и сразу идёт в чистый доход
      payoutMonth: addMonths(k, 1),
    };
  }
  return out;
}

// Продажи Литнета по месяцам: полная цена, роялти и комиссия Литнета (основное агентское вознаграждение, «основное АВ»)
// = полная цена − роялти. Продажи других площадок не входят. По оферте скидка не больше этой комиссии минус 1 ₽.
export function litnetMoneyByMonth(sales) {
  const out = {};
  for (const x of sales) {
    if (x.platform && x.platform.toLowerCase() !== 'литнет') continue;
    if (!x.date) continue;
    const e = (out[monthKey(x.date)] ||= { gross: 0, royalty: 0, fee: 0 });
    e.gross += x.gross != null ? Number(x.gross) || 0 : (Number(x.price) || 0) * (Number(x.qty) || 0);
    e.royalty += Number(x.royalty) || 0;
  }
  for (const e of Object.values(out)) { e.gross = r2(e.gross); e.royalty = r2(e.royalty); e.fee = r2(e.gross - e.royalty); }
  return out;
}
export const litnetFeeByMonth = (sales) => Object.fromEntries(Object.entries(litnetMoneyByMonth(sales)).map(([k, v]) => [k, v.fee]));

// Использованный бюджет «Литнет платит» для порога и скидки: сколько рекламы открутилось в календарном месяце
// (расход в день × прошедшие дни кампаний; где есть отчёты таргетологов — их факт). Текущий месяц — прогноз на весь месяц.
export function litnetDiscountBase(spend, forecast, today) {
  const cur = monthKey(today), out = {};
  for (const [k, v] of Object.entries(spend)) if (k < cur && v.litnet) out[k] = v.litnet;
  const f = forecast?.month === cur ? forecast.litnet : 0;
  const now = f || spend[cur]?.litnet || 0;
  if (now) out[cur] = r2(now);
  return out;
}

// Предупреждение: расход в текущем месяце идёт ниже порога
export function litnetPace(spendSoFar, today, { threshold = 10000 } = {}, forecast = null) {
  const mk = monthKey(today);
  const dom = Number(today.slice(8, 10));
  const total = daysInMonth(mk);
  const left = total - dom;
  // прогноз: по плану кампаний (если известен), иначе по нынешнему темпу
  const projected = forecast != null ? r2(forecast) : r2((spendSoFar / dom) * total);
  const remaining = Math.max(0, r2(threshold - spendSoFar));
  return {
    month: mk, spendSoFar, threshold, projected, daysLeft: left,
    reached: spendSoFar >= threshold,
    onTrack: spendSoFar >= threshold || projected >= threshold,
    remaining,
    perDayNeeded: left > 0 ? r2(remaining / left) : remaining,
  };
}

// ---------- окупаемость кампании ----------
// Пересечения кампаний: [{id, name, from, to}] для каждой кампании
export function campaignOverlaps(c, campaigns) {
  if (!c.start) return [];
  const cEnd = c.end || '9999-12-31';
  return campaigns.filter((o) => o.id !== c.id && !o.oneOff && o.start && o.start <= cEnd && (o.end || '9999-12-31') >= c.start)
    .map((o) => ({ id: o.id, name: o.name, from: o.start > c.start ? o.start : c.start, to: (o.end || '9999-12-31') < cEnd ? (o.end || cEnd) : cEnd }));
}

// ctx: { sales, legacyDays, reports, campaigns, dataEnd, baseDays, today? }
export function campaignMetrics(c, ctx) {
  const dataEnd = ctx.dataEnd;
  if (!c.start || c.start > dataEnd) return { status: 'planned', overlaps: campaignOverlaps(c, ctx.campaigns || []) };
  const end = c.end && c.end < dataEnd ? c.end : dataEnd;
  const bookId = c.scope === 'all' ? null : c.bookId || null;
  // ctx.period {from, to} — считать только дни этого периода (например, календарного месяца); база — та же
  const pFrom = ctx.period && ctx.period.from > c.start ? ctx.period.from : c.start;
  const pTo = ctx.period && ctx.period.to < end ? ctx.period.to : end;
  if (pTo < pFrom) return { status: 'planned', overlaps: campaignOverlaps(c, ctx.campaigns || []) };
  const days = countDays(pFrom, pTo);
  const during = incomeSeries(ctx.sales, ctx.legacyDays, pFrom, pTo, bookId);
  // дни сбоя (реклама не крутилась не по моей вине) не портят ни базу, ни средний доход во время рекламы
  const out = ctx.outages || outageSet(ctx.days || []);
  const duringOk = during.filter((x) => !out.has(x.date));
  const unlinkedDirect = c.src === 'direct' && c.scope !== 'all' && !bookId;
  const avgDuring = unlinkedDirect ? null : avgSeries(duringOk.length ? duringOk : during, 'royalty', false);
  const qtyDuring = unlinkedDirect ? 0 : during.reduce((a, x) => a + x.qty, 0);
  const others = (ctx.campaigns || []).filter((o) => o.id !== c.id && o.start && !o.oneOff); // разовые расходы — не кампании
  const adOn = (d) => others.some((o) => d >= o.start && d <= (o.end || '9999-12-31'));

  // база для сравнения
  // Ручная (сумма или свой период) — только для «примерки» на экране. Авто: N последних чистых дней до старта
  // (по умолчанию 14, без дней любой другой рекламы, поиск до 60 дней назад); меньше 5 — предупреждение.
  let baseline = null, baseQty = null, baseFrom = null, baseTo = null, baseSource = 'auto', baseDaysUsed = 0;
  const baseNotes = [];
  const mode = c.baseMode || 'auto';
  let picked = [];
  if (mode === 'value' && c.baseValue != null && c.baseValue !== '') {
    baseline = Number(c.baseValue); baseSource = 'manual';
  } else if (mode === 'range' && c.baseFrom && c.baseTo) {
    baseSource = 'range';
    picked = incomeSeries(ctx.sales, ctx.legacyDays, c.baseFrom, c.baseTo, bookId).filter((x) => x.known);
    if (picked.some((x) => adOn(x.date))) baseNotes.push('overlap');
  } else {
    // N последних дней до старта, когда не шла никакая реклама; если рядом таких мало — ищем раньше (до 60 дней назад)
    const n = c.baseDays || ctx.baseDays || 14;
    picked = incomeSeries(ctx.sales, ctx.legacyDays, addDays(c.start, -60), addDays(c.start, -1), bookId)
      .filter((x) => x.known && !adOn(x.date) && !out.has(x.date)).slice(-n);
    if (picked.length < 5) baseNotes.push('few');
  }
  if (picked.length) {
    baseDaysUsed = picked.length;
    baseline = r2(picked.reduce((a, x) => a + x.royalty, 0) / picked.length);
    baseQty = picked.reduce((a, x) => a + x.qty, 0) / picked.length;
    baseFrom = picked.reduce((a, x) => (x.date < a ? x.date : a), picked[0].date);
    baseTo = picked.reduce((a, x) => (x.date > a ? x.date : a), picked[0].date);
  }

  if (unlinkedDirect) { baseline = null; baseQty = null; }

  // расход по дням (факт из отчётов, иначе бюджет ÷ дни)
  const cap = ctx.today || null; // отчёт с будущим концом обрезаем только по «сегодня»
  const mySpend = campaignDailySpend(c, ctx.reports, cap);
  const spendTotal = during.reduce((a, x) => a + (mySpend[x.date] || 0), 0);
  const spendPerDay = days ? spendTotal / days : 0;
  const myReps = ctx.reports.filter((r) => r.campaignId === c.id && r.start && r.end && r.spend != null && r.spend !== '' && Number.isFinite(Number(r.spend)));
  const coveredDays = during.filter((x) => myReps.some((r) => x.date >= r.start && x.date <= r.end)).length;
  const exactDays = during.filter(x=>myReps.some(r=>x.date>=r.start&&x.date<=r.end&&(r.start===r.end || (r.src==='direct'&&r.dailySpend&&Object.hasOwn(r.dailySpend,x.date))))).length;
  const proratedDays = coveredDays-exactDays;
  const missingReportDays = days-coveredDays;
  const incompleteSpend = c.src==='direct' && coveredDays<days;
  const spendSource = incompleteSpend?'incomplete':!coveredDays ? 'budget' : coveredDays === days ? 'reports' : 'mixed';

  // Прирост по дням. В дни пересечения с другими кампаниями прирост делится между ними
  // пропорционально расходу в день (поровну, если расход неизвестен) — доход дня не считается дважды.
  const overlaps = campaignOverlaps(c, others);
  const otherSpend = overlaps.length ? others.filter((o) => overlaps.some((x) => x.id === o.id)).map((o) => ({ o, sp: campaignDailySpend(o, ctx.reports, cap) })) : [];
  let upliftSum = 0, extraQtySum = 0, overlapDays = 0;
  for (const x of during) {
    let share = 1;
    const act = otherSpend.filter(({ o }) => x.date >= o.start && x.date <= (o.end || '9999-12-31'));
    if (act.length) {
      overlapDays++;
      const mine = mySpend[x.date] || 0;
      const tot = mine + act.reduce((a, { sp }) => a + (sp[x.date] || 0), 0);
      share = tot > 0 ? mine / tot : 1 / (act.length + 1);
    }
    if (baseline != null) upliftSum += (x.royalty - baseline) * share;
    if (baseQty != null) extraQtySum += (x.qty - baseQty) * share;
  }
  const uplift = baseline == null ? null : upliftSum / days;
  const payback = uplift == null || incompleteSpend ? null : uplift - spendPerDay;
  const extraQtyPerDay = baseQty == null ? null : extraQtySum / days;
  return {
    status: c.end && c.end < dataEnd ? 'finished' : 'active',
    from: pFrom, to: pTo, days, bookId,
    spendPerDay: r2(spendPerDay), spendTotal: r2(spendTotal), spendSource, exactDays, proratedDays, missingReportDays,
    avgDuring, baseline, baseFrom, baseTo, baseSource, baseDaysUsed, baseNotes,
    overlaps, overlapDays,
    uplift: uplift == null ? null : r2(uplift),
    payback: payback == null ? null : r2(payback),
    paybackTotal: payback == null ? null : r2(payback * days),
    threshold: baseline == null || incompleteSpend ? null : r2(baseline + spendPerDay), // доход/день, при котором реклама окупается
    qtyDuring,
    costPerSale: qtyDuring && !incompleteSpend ? r2(spendTotal / qtyDuring) : null,
    costPerExtraSale: !incompleteSpend && extraQtyPerDay && extraQtyPerDay > 0 ? r2(spendPerDay / extraQtyPerDay) : null,
    paysOff: payback == null ? null : payback >= 0,
  };
}

// CTR и CPC из недельных строк отчёта
export const ctr = (r) => (r.impressions ? r.clicks / r.impressions : null);
export const cpc = (r) => (r.clicks ? r.spend / r.clicks : null);

// ---------- Rocket, налоги, чистый доход ----------
// months[месяц] = { rocketIndex, rocketFee, litnetSpend?, extraAdSpend? }
// Финансы месяца продаж.
// Чистый = роялти + скидка «Литнет платит» − Rocket − использованный рекламный бюджет − налог. Ожидаемая выплата Литнета за месяц продаж = роялти Литнета − Rocket + скидка
// (подтверждённая, иначе ожидаемая). litnet: {месяц: {gross, royalty, fee}} — продажи Литнета (litnetMoneyByMonth).
export function monthFinance(key, { sales, legacyDays, spend, discounts, months = {}, settings = {}, litnet = null }) {
  const ser = incomeSeries(sales, legacyDays, monthStart(key), monthEnd(key));
  const royalty = sumSeries(ser);
  const gross = sumSeries(ser, 'gross');
  const m = months[key] || {};
  const rocketFee = Number(m.rocketFee) || 0;
  const sp = spend[key] || { litnet: 0, own: 0, other: 0 };
  const dsc = discounts[key];
  const discount = dsc?.applied || 0; // скидка «Литнет платит» — автоматически, по оферте
  const expectedDiscount = 0;
  const extra = Number(m.extraAdSpend) || 0;
  const ownSpend = r2(sp.own + sp.other + extra);
  const adSpend = r2(sp.litnet + ownSpend); // использованный рекламный бюджет за месяц
  const taxRate = (Number(settings.taxRate) || 0) / 100;
  const base = settings.taxBase === 'royalty' ? royalty : gross; // по умолчанию — от полной цены книг
  const tax = r2(base * taxRate);
  const net = r2(royalty + discount - rocketFee - adSpend - tax);
  const lm = litnet ? litnet[key] || { gross: 0, royalty: 0, fee: 0 } : { gross, royalty, fee: r2(gross - royalty) };
  const payDisc = dsc ? dsc.discount : 0;
  const payoutExpected = r2(lm.royalty - rocketFee + payDisc);
  const payoutActual = m.payoutActual != null && m.payoutActual !== '' ? Number(m.payoutActual) : null;
  return {
    month: key, royalty, gross, rocketIndex: m.rocketIndex ?? null, rocketFee,
    afterRocket: r2(royalty - rocketFee),
    litnetFee: lm.fee, litnetRoyalty: lm.royalty,
    litnetSpend: sp.litnet, litnetDiscount: discount, expectedDiscount, ownSpend,
    adSpend, adCost: r2(adSpend - discount), taxBase: r2(base), tax,
    net, netExpected: r2(net + expectedDiscount),
    payoutExpected, payoutDiscountExpected: !!dsc && dsc.status !== 'confirmed' && payDisc > 0,
    payoutActual, payoutDiff: payoutActual == null ? null : r2(payoutActual - payoutExpected),
  };
}

// «Деньги на руках» за календарный месяц (кассовый взгляд): выплата Литнета, пришедшая в этом месяце
// (за продажи прошлого месяца: фактическая, если введена, иначе ожидаемая) − оплачено за рекламу в этом месяце
// (оплаты «Литнет платит» + своя реклама и другие расходы) − налог, уплаченный в этом месяце (за прошлый месяц).
// firstMonth — первый месяц с данными продаж: раньше него выплата неизвестна (received = null), если не введена вручную.
export function monthCash(key, finOf, { payments = {}, spend = {}, months = {}, firstMonth = null } = {}) {
  const pk = addMonths(key, -1);
  const prev = finOf(pk);
  const unknown = prev.payoutActual == null && firstMonth && pk < firstMonth;
  const received = unknown ? null : prev.payoutActual != null ? prev.payoutActual : prev.payoutExpected;
  const sp = spend[key] || { litnet: 0, own: 0, other: 0 };
  const paidAds = r2((payments[key] || 0) + sp.own + sp.other + (Number(months[key]?.extraAdSpend) || 0));
  const taxPaid = prev.tax;
  return { month: key, received: received == null ? null : r2(received), receivedEstimated: prev.payoutActual == null, paidAds, taxPaid, cash: received == null ? null : r2(received - paidAds - taxPaid) };
}

// ---------- цели ----------
// цели по месяцам: путь к большой цели (planPath), поверх — свои правки (planOverrides)
export const planOverridesOf = (s) => ({ ...(s?.planPath || {}), ...(s?.planOverrides || {}) });
export function buildPlan({ startMonth = '2026-10', startAmount = 50000, growth = 0.12, count = 13, overrides = {} } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const key = addMonths(startMonth, i);
    const auto = Math.round(startAmount * (1 + growth) ** i);
    out.push({ month: key, auto, plan: overrides[key] != null && overrides[key] !== '' ? Number(overrides[key]) : auto });
  }
  return out;
}
export function rollingAverage(values, n = 3) {
  return values.map((v, i) => {
    if (v == null) return null;
    const win = values.slice(Math.max(0, i - n + 1), i + 1).filter((x) => x != null);
    return win.length < n ? null : win.reduce((a, b) => a + b, 0) / n;
  });
}
// planRows: план + факт по месяцам (royalty из incomeSeries), скользящее среднее за 3 месяца
export function goalRows(plan, factByMonth, currentMonth, { observedOnly = false } = {}) {
  const facts = plan.map((p) => (p.month <= currentMonth ? factByMonth[p.month] ?? (observedOnly ? null : 0) : null));
  const ra = rollingAverage(observedOnly ? facts.map((v,i)=>plan[i].month===currentMonth?null:v) : facts, 3);
  return plan.map((p, i) => ({
    ...p, fact: facts[i], ma3: ra[i],
    diff: facts[i] == null ? null : r2(facts[i] - p.plan),
    done: facts[i] == null ? null : p.plan ? facts[i] / p.plan : null,
    partial: p.month === currentMonth,
  }));
}

// ---------- сравнение импорта с тем, что уже есть ----------
export function diffSales(existing, incoming, replacePeriod = true) {
  const ex = new Map(existing.map((s) => [s.id, s]));
  const inIds = new Set(incoming.map((s) => s.id));
  let added = 0, changed = 0, same = 0;
  for (const s of incoming) {
    const e = ex.get(s.id);
    if (!e) added++;
    else if (e.qty !== s.qty || Math.abs(e.royalty - s.royalty) > 0.004) changed++;
    else same++;
  }
  let removeIds = [];
  if (replacePeriod && incoming.length) {
    const from = incoming.reduce((a, s) => (s.date < a ? s.date : a), incoming[0].date);
    const to = incoming.reduce((a, s) => (s.date > a ? s.date : a), incoming[0].date);
    // выгрузка Литнета заменяет только строки Литнета; продажи с других площадок не трогаем
    removeIds = existing.filter((s) => s.date >= from && s.date <= to && !inIds.has(s.id) && (!s.platform || s.platform.toLowerCase() === 'литнет')).map((s) => s.id);
  }
  return { added, changed, same, removeIds };
}

// Безопасная повторная загрузка: неполный CSV дополняет базу, но не удаляет строки
// и не уменьшает уже сохраненные суммы без отдельной сверки первоисточника.
// При конфликте количества ИЛИ гонорара оставляем старую строку целиком.
export function safeSalesImport(existing = [], incoming = []) {
  const have = new Map(existing.map(s => [s.id, s]));
  const result = { rows: [], added: 0, increased: 0, same: 0, held: 0, retained: 0, ambiguous: 0, potentialDuplicates: 0 };
  const incomingIds = new Set(incoming.map(s => s.id));
  const dates = new Set(incoming.map(s => s.date));
  const key = s => [s.date, s.bookId, s.kind].join('|');
  const byGroup = new Map();
  for (const s of existing.filter(x => !x.manual && (!x.platform || String(x.platform).toLowerCase() === 'литнет'))) {
    const k = key(s);
    if (!byGroup.has(k)) byGroup.set(k, []);
    byGroup.get(k).push(s);
  }
  for (const row of incoming) {
    const prev = have.get(row.id);
    if (!prev) {
      // Другая цена за те же книгу/день при отсутствии прежних строк в файле
      // может означать старую неполную выгрузку, а не новые продажи.
      const prior = byGroup.get(key(row)) || [];
      if (prior.some(s => !incomingIds.has(s.id))) { result.ambiguous++; continue; }
      result.rows.push(row); result.added++; continue;
    }
    if (row.qty === prev.qty && Math.abs(row.royalty - prev.royalty) < 0.005) { result.same++; continue; }
    // Не смешиваем новую сумму и старое количество: это мог быть частичный отчет.
    if (row.qty < prev.qty || row.royalty + 0.005 < prev.royalty) {
      result.held++; continue;
    }
    result.rows.push(row); result.increased++;
  }
  result.retained = existing.filter(s => dates.has(s.date)
    && (!s.platform || String(s.platform).toLowerCase() === 'литнет')
    && !incomingIds.has(s.id)).length;
  // Ручные продажи за дату, книгу и тип могут пересечься с выгрузкой;
  // автоматически удалять их небезопасно, поэтому сообщаем об этом отдельно.
  const groups = new Set(incoming.map(s => [s.date, s.bookId, s.kind].join('|')));
  result.potentialDuplicates = existing.filter(s => s.manual
    && (!s.platform || String(s.platform).toLowerCase() === 'литнет')
    && groups.has([s.date, s.bookId, s.kind].join('|'))).length;
  return result;
}

// Ручной результат дня (пока нет выгрузки Литнета). Полная цена восстанавливается из роялти 70 %.
// Если ручной ввод пересекается с выгрузкой, показываем предупреждение — не удаляем его молча.
// platform — площадка (Литнет, Литмаркет…); gross — сколько заплатили читатели (если не указано — роялти ÷ 70 %)
export function manualSaleRow({ date, book, bookId, kind, qty, royalty, gross = null, platform = 'Литнет' }) {
  const q = Math.max(1, Number(qty) || 1);
  const pl = (platform || 'Литнет').trim();
  const other = pl.toLowerCase() !== 'литнет';
  return {
    id: `${date}_${hashStr(book.trim().toLowerCase())}_m${kind === 'sub' ? 'p' : 's'}${other ? '_' + hashStr(pl.toLowerCase()) : ''}`,
    date, book, bookId: bookId || bookIdFor(book), kind: kind === 'sub' ? 'sub' : 'sale',
    price: r2((gross != null && gross !== '' ? Number(gross) : royalty / 0.7) / q), qty: Number(qty) || 0, royalty: r2(royalty), manual: true, platform: pl,
  };
}

// Цель текущего месяца: сколько сделано, прогноз, сколько нужно в день до конца месяца
// today — сегодняшняя дата: сегодняшний день ещё открыт (продажи за него набегают), поэтому «нужно в день»
// делим и на него — так же, как в колонке «Сегодня». Без today — дни после последнего дня с данными.
export function monthGoalStatus(planAmount, fact, dataEnd, today, out = null) {
  const mk = monthKey(dataEnd), dim = daysInMonth(mk), dom = Number(dataEnd.slice(8, 10));
  const left = dim - dom;
  const needDays = today && monthKey(today) === mk ? dim - Number(today.slice(8, 10)) + 1 : left;
  const forecast = dom ? paceForecast(fact, dom, dim, out) : 0;
  return {
    month: mk, plan: planAmount, fact, share: planAmount ? fact / planAmount : null,
    forecast, daysLeft: left, reached: fact >= planAmount, onTrack: forecast >= planAmount,
    needPerDay: needDays > 0 ? r2(Math.max(0, planAmount - fact) / needDays) : Math.max(0, r2(planAmount - fact)),
  };
}

// Налог по месяцам: сколько, с какой суммы, оплачен ли. unpaid — сумма неоплаченного за закончившиеся месяцы.
export function taxRows(keys, finOf, monthsMap, dataEnd) {
  const rows = keys.map((k) => {
    const f = finOf(k), m = monthsMap[k] || {};
    return { month: k, base: f.taxBase, tax: f.tax, paid: !!m.taxPaid, paidAt: m.taxPaidAt || '', closed: monthEnd(k) <= dataEnd };
  });
  return { rows, unpaid: r2(rows.filter((x) => x.closed && !x.paid).reduce((a, x) => a + x.tax, 0)), unpaidMonths: rows.filter((x) => x.closed && !x.paid && x.tax > 0).map((x) => x.month) };
}

// Сумма для чека по площадкам за месяц (в «Мой налог» в одном чеке можно несколько позиций). total — taxBase месяца:
// всё, что не разложилось по площадкам (старые дни без продаж по книгам, округления), — Литнет. Литнет — первым, дальше по сумме.
export function taxByPlatform(sales, key, total, base = 'gross') {
  const by = {};
  for (const s of sales || []) {
    if (monthKey(s.date) !== key) continue;
    const pl = String(s.platform || '').trim() || 'Литнет', name = pl.toLowerCase() === 'литнет' ? 'Литнет' : pl;
    by[name] = (by[name] || 0) + (base === 'royalty' ? Number(s.royalty) || 0 : (Number(s.price) || 0) * (Number(s.qty) || 0));
  }
  const others = Object.entries(by).filter(([n]) => n !== 'Литнет').map(([name, sum]) => ({ name, sum: r2(sum) })).filter((x) => x.sum > 0);
  const lit = r2(total - others.reduce((a, x) => a + x.sum, 0));
  return [...(lit > 0 ? [{ name: 'Литнет', sum: lit }] : []), ...others.sort((a, b) => b.sum - a.sum)];
}

// НПД (самозанятые): налог за месяц надо оплатить до 28-го числа следующего месяца
export const npdDeadline = (key) => `${addMonths(key, 1)}-28`;

// Rocket по месяцам. Комиссию списывают до 20-го числа следующего месяца, поэтому вносим за закончившиеся месяцы.
// ≈ продаж через Rocket = комиссия ÷ индекс; доля — сколько роялти съела комиссия.
export function rocketRows(keys, finOf, monthsMap, today) {
  const rows = keys.map((k) => {
    const f = finOf(k), m = monthsMap[k] || {};
    const fee = m.rocketFee != null && m.rocketFee !== '' ? Number(m.rocketFee) : null;
    const index = m.rocketIndex != null && m.rocketIndex !== '' ? Number(m.rocketIndex) : null;
    return {
      month: k, royalty: f.royalty, qty: f.qty ?? null, fee, index,
      sales: fee != null && index ? Math.round(fee / index) : null,
      // «Все продажи, шт» из кабинета Rocket — от них честная доля продаж через Rocket
      total: m.rocketTotal != null && m.rocketTotal !== '' ? Number(m.rocketTotal) : null,
      share: fee != null && f.royalty ? fee / f.royalty : null,
      closed: monthEnd(k) < today, chargeBy: `${addMonths(k, 1)}-20`,
    };
  });
  for (const x of rows) x.salesShare = x.sales != null && x.total ? x.sales / x.total : null;
  return { rows, missing: rows.filter((x) => x.closed && x.fee == null && x.royalty > 0).map((x) => x.month) };
}

// Сигнал «таргет ухудшился»: по книге кампании за последние 7 дней доход упал на 25 %+ к предыдущим дням кампании
// или опустился ниже порога окупаемости. Если отчёт таргетологов добавлен за последние 7 дней — сигнал «отложен».
// channel=own identifies who pays, not who manages the ads (contractors can use it too).
export const isOwnDirect = c => c?.src==='direct'||/^direct_\d+$/.test(String(c?.id||''));
export function targetAlert(c, ctx, notes = []) {
  // Revenue changes are not a diagnosis of a self-managed ad campaign. Direct has its own API diagnostics.
  if(isOwnDirect(c))return null;
  const m = campaignMetrics(c, ctx);
  if (m.status !== 'active' || m.days < 10) return null;
  const end = m.to;
  const lastFrom = addDays(end, -6);
  const prevFrom = addDays(end, -13) > c.start ? addDays(end, -13) : c.start;
  const prevTo = addDays(end, -7);
  const avg = (from, to) => { const s = incomeSeries(ctx.sales, ctx.legacyDays, from, to, m.bookId); return s.length ? s.reduce((a, x) => a + x.royalty, 0) / s.length : null; };
  const last7 = avg(lastFrom, end);
  const prev = countDays(prevFrom, prevTo) >= 3 ? avg(prevFrom, prevTo) : null;
  const drop = prev ? 1 - last7 / prev : null;
  const reasons = [];
  if (drop != null && drop >= 0.25) reasons.push('drop');
  if (m.threshold != null && last7 < m.threshold) reasons.push('below');
  if (!reasons.length) return null;
  const recent = notes.filter((n) => n.campaignId === c.id && n.date >= lastFrom).length > 0;
  return { campaignId: c.id, name: c.name, last7: r2(last7), prev: prev == null ? null : r2(prev), drop, threshold: m.threshold, spendPerDay: m.spendPerDay, reasons, snoozed: recent, from: lastFrom, to: end };
}

// Подписки в дни выкладки глав и в остальные дни — по каждой книге (только дни с данными)
export function chapterEffect(sales, days, books, from, to) {
  return books.map((b) => {
    const ser = incomeSeries(sales, [], from, to, b.id).filter((x) => x.known);
    const ch = new Set(days.filter((d) => d.date >= from && d.date <= to && (d.events || []).some((e) => e.type === 'chapter' && e.bookId === b.id)).map((d) => d.date));
    const on = ser.filter((x) => ch.has(x.date)), off = ser.filter((x) => !ch.has(x.date));
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x.subQty, 0) / a.length : null);
    return { bookId: b.id, title: b.title, chapterDays: on.length, otherDays: off.length, subsOn: avg(on), subsOff: avg(off) };
  });
}

// «Литнет платит»: оплата таргетологам — бюджет кампании, вносится разом (дата оплаты, по умолчанию — старт).
// Скидка считается от оплат календарного месяца; меньше 10 000 ₽ программа не берёт, так что порог выполняется оплатой.
export function litnetPaymentsByMonth(campaigns) {
  const out = {};
  for (const c of campaigns) {
    if (c.channel !== 'litnet' || !c.budget) continue;
    const d = c.paidAt || c.start;
    if (!d) continue;
    const k = monthKey(d);
    out[k] = r2((out[k] || 0) + Number(c.budget));
  }
  return out;
}

// Сводка по кампании «как идёт таргет»: бюджет израсходован на X %, реклама вернула Y % потраченного
export function campaignProgress(c, m, today) {
  const total = c.start && c.end ? countDays(c.start, c.end) : null;
  const elapsedEnd = c.end && c.end < today ? c.end : today;
  const elapsed = c.start && c.start <= today ? countDays(c.start, elapsedEnd) : 0;
  const budget = Number(c.budget) || null;
  // есть отчёты о расходе за все дни — берём факт, иначе бюджет поровну по дням
  const spentToDate = m.spendSource === 'reports' || c.src==='direct' ? (m.spendTotal??null) : budget && total ? r2(budget / total * elapsed) : (m.spendTotal ?? null);
  const returned = m.uplift == null ? null : r2(m.uplift * m.days); // доход сверх базы, приписанный кампании
  return {
    day: elapsed, total, daysLeft: total ? Math.max(0, total - elapsed) : null,
    budget, spentToDate, left: budget && spentToDate != null ? r2(budget - spentToDate) : null,
    spentShare: budget && spentToDate != null ? spentToDate / budget : null,
    returned, returnShare: m.spendSource!=='incomplete' && returned != null && m.spendTotal ? returned / m.spendTotal : null,
  };
}

// Сводка по группе рекламы (вся платная / таргет Литнета / мой таргет)
// ctx — как для campaignMetrics, плюс today. Разовые расходы (oneOff) входят только в «потрачено».
export function adGroupSummary(camps, ctx) {
  const today = ctx.today || ctx.dataEnd;
  const r = { live: 0, perDaySpend: 0, perDayUplift: null, perDayPayback: null, returned: null, spent: 0, returnShare: null, paid: 0, plannedSpent: 0, budgetShare: null };
  let up = 0, hasUp = false, ret = 0, hasRet = false, spentWithData = 0;
  for (const k of camps) {
    if (!k.start || k.start > today) continue;
    const per = ctx.period;
    if (per && (k.start > per.to || (k.end && k.end < per.from))) continue;
    if (k.oneOff) { r.spent += Number(k.budget) || 0; continue; }
    const m = campaignMetrics(k, ctx);
    const noData = m.status === 'planned'; // уже идёт по датам, но выгрузки за эти дни ещё нет
    if (!noData) {
      r.spent += m.spendTotal;
      if (m.uplift != null) { ret += m.uplift * m.days; hasRet = true; spentWithData += m.spendTotal; }
    }
    const live = (!k.end || k.end >= today) && (!per || per.to >= today);
    if (live) {
      r.live++;
      r.perDaySpend += noData ? budgetPerDay(k) : m.spendPerDay;
      if (!noData && m.uplift != null) { up += m.uplift; hasUp = true; }
      const p = campaignProgress(k, noData ? { uplift: null, days: 0, spendTotal: 0 } : m, today);
      if (p.budget) { r.paid += p.budget; r.plannedSpent += p.spentToDate; }
    }
  }
  if (hasUp) { r.perDayUplift = r2(up); r.perDayPayback = r2(up - r.perDaySpend); }
  if (hasRet) { r.returned = r2(ret); r.returnShare = spentWithData ? ret / spentWithData : null; }
  r.perDaySpend = r2(r.perDaySpend); r.spent = r2(r.spent); r.paid = r2(r.paid); r.plannedSpent = r2(r.plannedSpent);
  r.budgetShare = r.paid ? r.plannedSpent / r.paid : null;
  return r;
}

// Аналитика дня: доход против среднего за 7 предыдущих дней и против того же дня неделю назад
export function dayStats(sales, legacyDays, date) {
  const day = incomeSeries(sales, legacyDays, date, date)[0];
  const prev7 = incomeSeries(sales, legacyDays, addDays(date, -7), addDays(date, -1)).filter((x) => x.known);
  const avg7 = prev7.length ? r2(prev7.reduce((a, x) => a + x.royalty, 0) / prev7.length) : null;
  const wk = incomeSeries(sales, legacyDays, addDays(date, -7), addDays(date, -7))[0];
  return {
    ...day, avg7, weekAgo: wk.known ? wk.royalty : null,
    vsAvg: avg7 ? day.royalty / avg7 - 1 : null,
    vsWeek: wk.known && wk.royalty ? day.royalty / wk.royalty - 1 : null,
  };
}

// ---------- сколько вкладывать в рекламу в следующем месяце, чтобы выйти на цель ----------
// Обычный доход в день — по дням без рекламы (последние 90 дней с данными); отдача рекламы — сколько ₽ дохода
// сверх обычного приносил 1 ₽ рекламы в прошлых кампаниях. Бюджет = (цель − обычный доход за месяц) ÷ отдача.
// ctx: { sales, legacyDays, campaigns, reports, settings, today, dataEnd }
export function budgetPlan(ctx) {
  const s = ctx.settings || {};
  const next = addMonths(monthKey(ctx.today), 1), days = daysInMonth(next);
  const plan = buildPlan({ startMonth: s.goalStart, startAmount: Number(s.goalAmount), growth: Number(s.goalGrowth) / 100, count: Number(s.goalMonths) || 13, overrides: planOverridesOf(s) });
  const goal = plan.find((p) => p.month === next)?.plan ?? null;
  // обычный доход: дни без любой рекламы
  const camps = (ctx.campaigns || []).filter((k) => !k.oneOff && k.start);
  const adOn = (d) => camps.some((k) => d >= k.start && d <= (k.end || '9999-12-31'));
  const clean = incomeSeries(ctx.sales, ctx.legacyDays || [], addDays(ctx.dataEnd, -89), ctx.dataEnd).filter((x) => x.known && !adOn(x.date));
  let organicPerDay = clean.length >= 3 ? r2(clean.reduce((a, x) => a + x.royalty, 0) / clean.length) : null;
  let organicDays = clean.length;
  if (organicPerDay == null) {
    // дней без рекламы почти нет — берём «обычный доход» (базу) последней кампании, у которой она посчитана
    const mctx = { sales: ctx.sales, legacyDays: ctx.legacyDays || [], reports: ctx.reports || [], campaigns: ctx.campaigns || [], dataEnd: ctx.dataEnd, baseDays: s.baseDays, today: ctx.today, days: ctx.days || [] };
    const withBase = [...camps].sort((a, b) => b.start.localeCompare(a.start)).map((k) => campaignMetrics(k, mctx)).find((m) => m.baseline != null);
    if (withBase) { organicPerDay = withBase.baseline; organicDays = withBase.baseDaysUsed; }
  }
  // отдача рекламы по прошлым кампаниям
  const sum = adGroupSummary(camps, { sales: ctx.sales, legacyDays: ctx.legacyDays || [], reports: ctx.reports || [], campaigns: ctx.campaigns || [], dataEnd: ctx.dataEnd, baseDays: s.baseDays, today: ctx.today });
  const roi = sum.returnShare != null && sum.returned != null ? sum.returnShare : null; // ₽ дохода сверх обычного на 1 ₽ рекламы
  const spentWithData = roi ? r2(sum.returned / roi) : 0;
  // уже заведённые кампании, которые идут и в следующем месяце: их бюджет по дням (бюджет ÷ дни кампании)
  const nFrom = next + '-01', nTo = monthEnd(next), bookedList = [];
  for (const k of camps) {
    if (k.start > nTo || (k.end && k.end < nFrom)) continue;
    const per = budgetPerDay(k);
    if (!per) continue;
    const spend = r2(per * countDays(k.start > nFrom ? k.start : nFrom, k.end && k.end < nTo ? k.end : nTo));
    bookedList.push({ id: k.id, name: k.name, spend });
  }
  const booked = r2(bookedList.reduce((a, x) => a + x.spend, 0));
  // свой общий бюджет на месяц (все каналы) — вписывает сама; заведённые кампании внутри него
  const plannedSet = Number((s.adBudget || {})[next]) || 0;
  // последний день без рекламы: давно — обычный доход сейчас, скорее всего, выше, а отдача рекламы завышена
  const organicLast = clean.length >= 3 ? clean[clean.length - 1].date : null;
  const out = { month: next, days, goal, organicPerDay, organicDays, organicMonth: organicPerDay == null ? null : r2(organicPerDay * days), roi, spentWithData, threshold: Number(s.litnetThreshold) || 10000, pct: (Number(s.litnetPct) || 20) / 100, booked, bookedList, plannedSet, organicLast, organicOld: !!organicLast && organicLast < addDays(ctx.dataEnd, -30) };
  if (goal == null || organicPerDay == null) return { ...out, status: 'nodata' };
  out.gap = r2(goal - out.organicMonth);
  if (out.gap <= 0) return { ...out, status: 'enough', budget: 0 };
  if (roi == null) return { ...out, status: 'noroi' };
  if (roi < 1) return { ...out, status: 'unprofitable' };
  // то, что принесут уже заведённые кампании, вычитаем из недостающего
  out.bookedIncome = r2(booked * roi);
  // сколько рекламы за месяц нужно на цель при прошлой отдаче (до тысячи вверх)
  out.need = Math.ceil(out.gap / roi / 1000) * 1000;
  out.lowData = spentWithData < 10000 || out.organicDays < 7;
  // свой бюджет задан — ничего не предлагаем сверху, только сверяем его с нужным
  if (plannedSet) {
    out.planned = Math.max(plannedSet, booked);
    out.short = Math.max(0, out.need - out.planned);
    return { ...out, status: 'planned', budget: 0 };
  }
  if (booked && out.bookedIncome >= out.gap) return { ...out, status: 'booked', budget: 0 };
  const raw = (out.gap - out.bookedIncome) / roi;
  // «Литнет платит» принимает от порога; округляем вверх до тысячи
  out.budget = Math.max(out.threshold, Math.ceil(raw / 1000) * 1000);
  out.extraIncome = r2(out.budget * roi);
  out.discount = out.budget >= out.threshold ? r2(out.budget * out.pct) : 0; // скидка Литнета вернётся с выплатой
  out.cost = r2(out.budget - out.discount);
  out.profit = r2(out.extraIncome - out.cost);
  out.status = 'ok';
  return out;
}

// ---------- лимит НПД: не больше 2,4 млн ₽ дохода за календарный год (со всех источников на НПД) ----------
// Превысила — право на НПД теряется с этого момента. Считаем заранее: сколько уже набралось с 1 января,
// прогноз по темпу последних трёх месяцев и месяц, в котором по прогнозу будет превышение.
export const NPD_LIMIT = 2400000;
// доход месяца для лимита — та же база, что и для налога (полная цена книг или роялти — как в настройках)
export const npdBaseFn = (sales, legacyDays, settings = {}) => (k) => sumSeries(incomeSeries(sales || [], legacyDays || [], k + '-01', monthEnd(k)), settings.taxBase === 'royalty' ? 'royalty' : 'gross');
export function npdLimitStatus(baseOf, today, { limit = NPD_LIMIT, other = 0 } = {}) {
  const y = today.slice(0, 4), cur = monthKey(today), lim = Number(limit) || NPD_LIMIT;
  const val = (k) => Math.max(0, Number(baseOf(k)) || 0);
  let ytd = Number(other) || 0;
  for (let k = `${y}-01`; k <= cur; k = addMonths(k, 1)) ytd += val(k);
  const dom = Number(today.slice(8, 10)), dim = daysInMonth(cur), curV = val(cur);
  const prev = [1, 2, 3].map((i) => val(addMonths(cur, -i))).filter((v) => v > 0);
  const curProj = dom ? (curV / dom) * dim : curV;
  const pace = prev.length ? prev.reduce((a, v) => a + v, 0) / prev.length : curProj; // в месяц
  // прогноз: этот месяц — по его темпу, дальше — по среднему трёх прошлых
  let cum = ytd - curV + Math.max(curV, curProj);
  const proj = [{ month: cur, cum }];
  for (let k = addMonths(cur, 1); k.slice(0, 4) === y; k = addMonths(k, 1)) { cum += pace; proj.push({ month: k, cum }); }
  // «не более 2,4 млн»: ровно лимит — можно, больше — уже превышение
  const breach = ytd > lim ? cur : (proj.find((p) => p.cum > lim + 0.5) || {}).month || null;
  const level = ytd > lim ? 'over' : breach && breach <= addMonths(cur, 1) ? 'next' : breach ? 'later' : ytd >= lim * 0.8 ? 'near' : 'ok';
  return { year: y, ytd: r2(ytd), limit: lim, left: r2(Math.max(0, lim - ytd)), share: ytd / lim, pace: r2(pace), yearEnd: r2(proj[proj.length - 1].cum), breach, level };
}

// ---------- большая цель: «500 000 ₽ чистыми в месяц к январю 2030» ----------
// база — средний месяц за последние 3 закончившихся; путь — ровный рост в % каждый месяц до цели
export function bigGoalPlan({ target, byMonth, startMonth, base }) {
  const n = Math.max(1, monthsBetween(startMonth, byMonth).length - 1);
  const b = Math.max(1000, Number(base) || 0); // ноль/минус — считаем от символической 1000, чтобы путь был
  const growth = (Number(target) / b) ** (1 / n) - 1;
  const path = Array.from({ length: n + 1 }, (_, i) => ({ month: addMonths(startMonth, i), value: Math.round(b * (1 + growth) ** i) }));
  const miles = path.filter((p) => p.month.endsWith('-12') || p.month === byMonth);
  return { n, base: b, growth, yearly: (1 + growth) ** 12 - 1, path, miles };
}

// Прогноз месяца по книгам (13.11.2026, её «да»): заработано с 1-го числа + темп последних 14 дней × оставшиеся дни.
// Темп по 14 дням, а не по месяцу: так видно и свежий взлёт новой книги, и спад старой.
export function bookMonthForecast(sales = [], dataEnd, { titles = {}, plan = null, days = 14 } = {}) {
  if (!dataEnd) return null;
  const m = dataEnd.slice(0, 7), dim = daysInMonth(m), dom = Number(dataEnd.slice(8, 10)), rem = dim - dom;
  const from14 = new Date(Date.parse(dataEnd + 'T00:00:00Z') - (days - 1) * 864e5).toISOString().slice(0, 10);
  const by = {};
  for (const s of sales) {
    if (!s.bookId || s.date > dataEnd) continue;
    const b = (by[s.bookId] ||= { id: s.bookId, title: titles[s.bookId] || s.bookId, fact: 0, last: 0, first: s.date });
    if (s.date < b.first) b.first = s.date;
    if (s.date.slice(0, 7) === m) b.fact += s.royalty || 0;
    if (s.date >= from14) b.last += s.royalty || 0;
  }
  // книга продаётся меньше 14 дней (новая) — темп по её дням, а не по 14
  const span = (b) => Math.max(1, Math.min(days, Math.round((Date.parse(dataEnd) - Date.parse(b.first)) / 864e5) + 1));
  const rows = Object.values(by).map(({ first, ...b }) => ({ ...b, fact: r2(b.fact), pace: r2(b.last / span({ first })), forecast: r2(b.fact + (b.last / span({ first })) * rem), fresh: span({ first }) < days })).filter((b) => b.forecast > 0).sort((a, b) => b.forecast - a.forecast);
  const fact = r2(rows.reduce((s, b) => s + b.fact, 0)), total = r2(rows.reduce((s, b) => s + b.forecast, 0)), pace = rows.reduce((s, b) => s + b.pace, 0);
  for (const b of rows) b.share = total ? b.forecast / total : 0;
  const gap = plan != null ? r2(plan - total) : null;
  return { month: m, dom, dim, rem, fact, total, pace: r2(pace), plan, gap, rows, needPerDay: gap > 0 && rem ? r2((plan - fact) / rem) : null };
}
