// Monthly report: reuse the finance and publication models, not separate estimates.
import {monthEnd, monthKey, addDays, spendByMonthChannel, monthFinance, litnetDiscounts, litnetMoneyByMonth, litnetPaymentsByMonth, incomeSeries, sumSeries, monthSpendForecast, litnetDiscountBase} from '../../js/calc.js';
import {financialLedger} from '../../js/sales-integrity.js';
import {chapterOutDates, charsAt, isAuthorTab} from './wcalc.js';
const R=v=>v==null?'нет данных':String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
const MONTHS=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
export const prevMonth=today=>{const y=Number(today.slice(0,4)),m=Number(today.slice(5,7));return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0');};
const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function manuscriptMonth(b,month){
  const from=month+'-01',end=monthEnd(month),prior=addDays(from,-1);
  const h=Object.fromEntries(Object.entries(b.history||{}).filter(([d,v])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&numeric(v)));
  const keys=Object.keys(h).sort(), last=keys.filter(d=>d<=end).at(-1);
  const created=String(b.createdAt||'').slice(0,10);
  const finished=String(b.finishedAt||'').slice(0,10);
  const chapters=Object.entries(chapterOutDates(b,end)).filter(([ch,date])=>date>=from&&date<=end&&!isAuthorTab(ch)&&!/^\s*(аннотация|синопсис|черновик|промт|каркас)/i.test(ch)).length;
  if((created> end&&!last&&!chapters)||(b.status==='idea'&&!last&&!chapters&&!b.fileId)||(finished&&finished<from&&(!last||last<from)))return {chars:0,chapters,complete:true};
  const baseline=charsAt(h,prior)??(b.monthStart?.from===from&&numeric(b.monthStart.chars)?b.monthStart.chars:null);
  let final=charsAt(h,end);
  if(last==null||last<from){
    // Never substitute today's manuscript for the end of a previous month.
    return {chars:null,chapters,complete:false};
  }
  const first=keys.find(d=>d>=from&&d<=end);
  const known=baseline!=null?baseline:h[first];
  const gain=numeric(final)&&numeric(known)?Math.max(0,final-known):null;
  const complete=baseline!=null&&(last===end||(finished&&finished>=from&&finished<=last))&&!(b.gainsDiag?.err);
  return {chars:gain,chapters,complete};
}
export function monthSummary(data={},month,today=addDays(monthEnd(month),1)){
  const end=monthEnd(month),previous=prevMonth(month+'-01'),inM=d=>String(d||'').slice(0,7)===month;
  const {sales,warnings}=financialLedger(data.sales||[]),legacyDays=(data.days||[]).filter(x=>x.income!=null),campaigns=data.campaigns||[],reports=data.reports||[],settings=data.settings||{};
  const months=Object.fromEntries((data.months||[]).filter(x=>x.id||x.month).map(x=>[x.id||x.month,x]));
  const spend=spendByMonthChannel(campaigns,reports,months,today);
  // Match the closed-month calculation in Income. Future campaigns/months are not included.
  const used=litnetDiscountBase(spend,monthSpendForecast(campaigns,reports,today),today);
  const litnet=litnetMoneyByMonth(sales.filter(s=>!s.platform||s.platform.toLowerCase()==='литнет'));
  const caps=Object.fromEntries(Object.entries(litnet).filter(([k])=>k<monthKey(today)).map(([k,v])=>[k,v.fee]));
  const confirmed=Object.fromEntries(Object.entries(months).filter(([k,m])=>m.litnetDiscountConfirmed).map(([k,m])=>[k,{amount:m.litnetDiscountAmount}]));
  const discounts=litnetDiscounts(used,{threshold:Number(settings.litnetThreshold??10000),pct:Number(settings.litnetPct??20)/100,payments:litnetPaymentsByMonth(campaigns),caps,forecastMonth:monthKey(today),toDate:{used:spend[monthKey(today)]?.litnet||0,fee:litnet[monthKey(today)]?.fee??0}},confirmed);
  const fin=monthFinance(month,{sales,legacyDays,spend,discounts,months,settings,litnet});
  const incomePrev=sumSeries(incomeSeries(sales,legacyDays,previous+'-01',monthEnd(previous)));
  const books=(data.w_books||[]).map(b=>({...manuscriptMonth(b,month),title:b.title||'Книга без названия'}));
  const incomplete=books.filter(b=>!b.complete);
  const known=books.filter(b=>b.chars!=null);
  const chars=known.length?known.reduce((n,b)=>n+b.chars,0):null;
  const chapters=books.reduce((n,b)=>n+b.chapters,0);
  const rocketKnown=months[month]?.rocketFee!=null&&months[month]?.rocketFee!=='';
  const lastSale=sales.map(s=>s.date).filter(d=>d<=end).sort().at(-1)||null;
  const stats=(data.d_snap||[]).find(x=>x.id==='stats');
  const directActive=campaigns.some(c=>c.channel==='own'&&c.start<=end&&(!c.end||c.end>=month+'-01')&&String(c.id||'').startsWith('direct_'));
  const directGap=directActive&&(!stats?.spendTo||stats.spendTo<end||!!stats.incomeError||!stats.incomeAt);
  const issues=[];
  if(!rocketKnown)issues.push('Комиссия Rocket ещё не внесена');
  if(!lastSale||lastSale<end)issues.push('Последняя записанная продажа: '+(lastSale||'нет данных')+'; полнота месяца не подтверждена');
  if(warnings.length)issues.push('В финансовом реестре есть расхождения');
  if(directGap)issues.push('Передача расходов Директа за весь месяц не подтверждена');
  return {month,income:fin.royalty,incomePrev,chars,chapters,spend:fin.adSpend,found:(data.w_piracy||[]).filter(f=>inM(f.foundAt)&&f.status!=='skip').length,gone:(data.w_piracy||[]).filter(f=>inM(f.goneAt)).length,
    finance:fin,rocketKnown,discountConfirmed:!!confirmed[month],books,incomplete,issues};
}
export function monthLetter(s){
  const name=MONTHS[Number(s.month.slice(5,7))-1],f=s.finance;
  const ch=s.incomePrev?' ('+(s.income>=s.incomePrev?'+':'−')+Math.round(Math.abs(s.income-s.incomePrev)/s.incomePrev*100)+' % к прошлому месяцу)':'';
  const partial=s.incomplete.length>0, preliminary=partial||s.issues.length>0;
  const lines=[
    s.chars==null||partial&&s.chars===0?'Прирост рукописей: недостаточно истории для расчёта':'Прирост рукописей: '+R(s.chars)+' знаков ('+(s.chars/40000).toFixed(1).replace('.',',')+' а.л.)'+(partial?' — по доступной истории':''),
    'Вышло глав (по календарю): '+s.chapters,
    'Роялти: '+R(s.income)+' ₽'+ch,
    'Реклама: '+R(s.spend)+' ₽'+(s.income?' — '+Math.round(s.spend/s.income*100)+' % от роялти':'')+' (расчёт «Доходов», включая распределение бюджета)',
    '  Литнет: '+R(f.litnetSpend)+' ₽; собственная и прочая: '+R(f.ownSpend)+' ₽',
    'Rocket: '+(s.rocketKnown?R(f.rocketFee)+' ₽':'ещё не внесён'),
    'Скидка «Литнет платит»: '+R(f.litnetDiscount)+' ₽'+(s.discountConfirmed?'':' (расчётная)'),
    'Налог: '+R(f.tax)+' ₽ (расчёт по настройкам «Доходов»)',
    'Чистый доход: '+(s.rocketKnown?R(f.net)+' ₽ (расчётный)':'не окончательный — ожидается Rocket'),
    'Пираты: найдено копий '+s.found+', удалено '+s.gone
  ];
  const bookLines=s.books.filter(b=>b.chapters||b.chars>0).map(b=>b.title+': '+b.chapters+' глав, '+(b.chars==null?'объём неизвестен':R(b.chars)+' знаков'+(b.complete?'':' (частично)')));
  const notes=[...s.issues,...(partial?['Неполная история рукописей: '+s.incomplete.map(b=>b.title).join(', ')]:[])];
  return {subject:'Итог месяца: '+name+' '+s.month.slice(0,4)+(preliminary?' (предварительный)':''),text:'Ваш '+name+' в цифрах:\n\n'+lines.map(l=>'• '+l).join('\n')+(bookLines.length?'\n\nПо книгам:\n'+bookLines.join('\n'):'')+(notes.length?'\n\nОграничения отчёта:\n'+notes.join('\n'):'')+'\n\nПодробности — в Мастерской и Доходах.'};
}
export const MONTH_COLLECTIONS=['w_books','sales','campaigns','reports','days','months','w_piracy','d_snap'];
export function monthDataReady(store){
  return store?.mode==='firebase'&&!!store.user?.uid&&store.settingsServerLoaded===true&&store.sync!=='error'&&MONTH_COLLECTIONS.every(k=>store.loaded?.[k]===true&&!store.pending?.[k]);
}
