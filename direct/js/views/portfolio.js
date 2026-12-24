// Недельный контроль и месячный финансовый план: ручные лимиты, фактический расход из API, без управления ставками.
import { esc, acts, forms, changes, toast } from '../../../js/ui.js';
import { rub, num, fmtMonth, fmtShort } from '../../../js/format.js';
import { addMonths, addDays, weekStart, outageSet } from '../../../js/calc.js';
import { normalizePortfolio, portfolioSummary, weeklyPortfolioSummary, amountOrNull } from '../portfolio.js';
import { metrikaOf } from './metrika.js';
import { demo } from '../demo.js';
const cash = v => v == null ? '—' : rub(v, 0);
const app = () => window.__app;
export function portfolioOf(a, month = null) {
  const c = a.ctx(), current = c.today.slice(0,7), next = addMonths(current,1);
  const selected = [current,next].includes(month || a.ui.portfolioMonth) ? (month || a.ui.portfolioMonth) : current;
  return portfolioSummary({ month: selected, today: c.today, plan: c.settings.direct?.portfolio?.[selected],
    stats: a.snap('stats') || {}, campaigns: a.snap('main')?.campaigns || [], metrika: metrikaOf(c) || {}, skip: outageSet(c.data.days || []) });
}
const weeksOf = today => { const w=weekStart(today); return [addDays(w,-7),w,addDays(w,7)]; };
export function weeklyPortfolioOf(a, week = null) {
  const c=a.ctx(), weeks=weeksOf(c.today), selected=weeks.includes(week || a.ui.portfolioWeek) ? (week || a.ui.portfolioWeek) : weeks[1];
  return weeklyPortfolioSummary({week:selected,today:c.today,plan:c.settings.direct?.weeklyPortfolio?.[selected],stats:a.snap('stats')||{},campaigns:a.snap('main')?.campaigns||[],metrika:metrikaOf(c)||{},skip:outageSet(c.data.days||[])});
}
export function portfolioCard(a) {
  if (demo.on || a.ctx().settings.direct?.sandbox) return '';
  const c = a.ctx(), current = c.today.slice(0,7), next = addMonths(current,1), weekly=a.ui.portfolioMode !== 'month', p=weekly ? weeklyPortfolioOf(a) : portfolioOf(a);
  const period=weekly?p.week:p.month, unit=weekly?'неделю':'месяц', mode=weekly?'week':'month';
  const options = (weekly?weeksOf(c.today):[current,next]).map(m=>'<option value="'+m+'"'+(m===period?' selected':'')+'>'+esc(weekly?fmtShort(m)+' – '+fmtShort(addDays(m,6)):fmtMonth(m))+'</option>').join('');
  const tabs='<div class="row" style="margin:8px 0"><button type="button" data-act="portfolio.week"'+(weekly?' class="primary"':'')+'>Неделя</button><button type="button" data-act="portfolio.month"'+(!weekly?' class="primary"':'')+'>Месяц</button></div>';
  const input = (name,v,placeholder='') => '<input name="'+esc(name)+'" type="number" min="0" max="100000000" step="1" value="'+esc(v ?? '')+'" placeholder="'+placeholder+'">';
  const show = p.rows.filter(r=>r.cost>0 || r.cap!=null || (r.state && r.state!=='ARCHIVED' && r.state!=='ENDED'));
  const line = (r) => '<div class="item"><div class="row between"><b>'+esc(r.name)+'</b><span>'+cash(r.cost)+'</span></div><div class="small muted">'+esc(r.goal || 'Цель не определена')+' · покупки: '+(r.buy==null?'—':num(r.buy))+(r.cpaBuy!=null?' · '+cash(r.cpaBuy)+' за цель':'')+'</div><div class="small">'+(r.cap!=null?'Контрольный лимит: '+cash(r.cap)+(r.capSource==='direct'?' · из Яндекса':' · вручную'):'Лимит периода не подтверждён')+'</div>'+
    (weekly && r.directWeeklyLimit!=null&&r.capSource!=='direct'?'<p class="small muted">Сейчас в стратегии Яндекса: '+cash(r.directWeeklyLimit)+'/нед. с НДС'+(!r.autoEligible?' · не входит в автоматический лимит':'')+'</p>':'')+
    (r.status==='limit'?'<p class="small warnc">Лимит достигнут: проверьте расход и примите решение в Директе.</p>':r.remaining!=null?'<p class="small muted">Остаток лимита: '+cash(r.remaining)+'</p>':'')+'</div>';
  return '<div class="card"><div class="row between"><h2 style="margin:0">Бюджет под контролем</h2><select aria-label="Период бюджета" data-chg="portfolio.period">'+options+'</select></div>'+tabs+
    '<p class="small muted">'+(weekly?'Контроль с понедельника по воскресенье, по московскому времени. Все суммы с НДС. Следующая неделя планируется отдельно, остатки не переносятся автоматически.':'Месячный план, не баланс Яндекса. Расходы своего Директа с НДС; бюджет Литнета — отдельно, по вашему плану, не фактический расход.')+'</p>'+
    '<div class="tiles d-tiles"><div><div class="k">Свой расход</div><div class="v">'+(p.evidence.ready||p.spent>0?cash(p.spent):'—')+'</div><div class="s">'+(p.future?'период впереди':p.evidence.ready?'по отчёту, включая сегодня':'последние доступные данные')+'</div></div><div><div class="k">Остаток своего лимита</div><div class="v">'+cash(p.remaining)+'</div></div>'+(p.manualOwn!=null?'<div><div class="k">Свободный резерв</div><div class="v">'+cash(p.reserve)+'</div></div>':'')+'<div><div class="k">'+(weekly?'План контроля недели':'Весь план')+'</div><div class="v">'+cash(weekly?p.own:p.resource)+'</div><div class="s">'+(p.ownSource==='direct'?'лимиты активных кампаний'+(p.inactiveSpent>0?' + расход остановленных '+cash(p.inactiveSpent):''):p.ownSource==='mixed'?'Яндекс + ручные лимиты':p.ownSource==='manual'?'ручной план':'не подтверждён')+'</div></div></div>'+
    (weekly&&p.activeApiLimit!=null?'<p class="small muted">Лимит активных кампаний Яндекса: '+cash(p.activeApiLimit)+' с НДС. Черновики и неизвестные статусы в него не входят.</p>':'')+
    (!p.evidence.ready?'<p class="small warnc">'+esc(p.evidence.reason)+' Обновите Директ: остаток не считаем по неполным данным.</p>':'')+
    (p.overallocated || p.reserve<0 || p.remaining<0?'<p class="small warnc">План превышен или распределено больше лимита. Не пополняйте кабинет автоматически.</p>':'')+
    '<div class="list">'+(show.length?show.map(line).join(''):'<p class="small muted">Кампании появятся после обновления Директа.</p>')+'</div>'+
    '<details class="d-more"><summary>Свой контрольный план (необязательно)</summary><form class="settings-form" data-form="portfolio.save" data-period="'+period+'" data-mode="'+mode+'"><div class="f2"><div><label>Общий ручной лимит на '+unit+', ₽</label>'+input('own',p.manualOwn,weekly&&['direct','mixed'].includes(p.ownSource)?'Авто: '+p.own:'не задан')+'</div>'+(weekly?'':'<div><label>Литнет / другие подрядчики, ₽</label>'+input('external',p.external,'25000')+'</div>')+'</div>'+
    '<div class="list">'+show.map(r=>'<div class="item"><label class="small">'+esc(r.name)+' — свой лимит, ₽</label>'+input('cap_'+r.id,r.manualCap,r.capSource==='direct'?'Авто: '+r.cap:'не задан')+'</div>').join('')+'</div>'+
    '<div class="row d-save"><button type="submit">Сохранить план</button></div></form></details><p class="small muted">Для текущей недели лимиты берутся из Яндекса, если нет ручного переопределения. Пустое поле возвращает автоматический режим. Для прошлых и будущих недель и месяца нужен отдельный план, если он необходим. Реальный бюджет меняется только в Яндекс Директе. Покупки — цели автора, не продажи конкретной книги.</p></div>';
}
acts['portfolio.week']=()=>{ const a=app(); a.ui.portfolioMode='week'; a.rerender(); };
acts['portfolio.month']=()=>{ const a=app(); a.ui.portfolioMode='month'; a.rerender(); };
changes['portfolio.period'] = (v) => { const a=app(); if(a.ui.portfolioMode==='month') a.ui.portfolioMonth=v; else a.ui.portfolioWeek=v; a.rerender(); };
forms['portfolio.save'] = async (fd, el) => {
  const a=app(), c=a.ctx(), period=el.dataset.period, current=c.today.slice(0,7), weekly=el.dataset.mode==='week', key=weekly?'weeklyPortfolio':'portfolio';
  if (demo.on || c.settings.direct?.sandbox || !(weekly?weeksOf(c.today):[current,addMonths(current,1)]).includes(period)) return false;
  const d=c.settings.direct || {}, prior=normalizePortfolio(d[key]?.[period]), allocations={...prior.allocations};
  const get = k => {const raw=fd.get(k); const v=amountOrNull(raw); if (String(raw??'').trim() && v==null) throw Error('Введите неотрицательную сумму'); return v;};
  let own,external;
  try {
    own=get('own'); external=weekly?null:get('external');
    for (const k of fd.keys()) if (/^cap_\d+$/.test(k)) {const v=get(k),id=k.slice(4); if(v==null) delete allocations[id]; else allocations[id]=v;}
  } catch(e) {toast(e.message);return false;}
  if (own!=null && Object.values(allocations).reduce((a,n)=>a+n,0)>own) {toast('Сумма лимитов кампаний больше бюджета периода.');return false;}
  await a.store.saveSettings({direct:{...d,[key]:{...(d[key]||{}),[period]:{own,external,allocations}}}});
  toast('План сохранён. Реклама не менялась.');
};
