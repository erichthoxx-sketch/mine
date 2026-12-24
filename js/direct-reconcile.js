// Узкая сверка расходов по официальному CSV Яндекс Директа. Только план, без записи.
import { parseCsv, reportId } from './parse.js';
import { parseDateRu } from './format.js';
import { addDays, eachDay, weekStart } from './calc.js';
const header=['День','Название кампании','№ Кампании','Расход, ₽','Клики','Конверсии','CR, %','CPA, ₽','Показы'];
const isoDate=s=>{const d=new Date(String(s)+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(String(s))&&!Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;};
const integer=s=>/^\d+$/.test(s||'')&&Number.isSafeInteger(Number(s))?Number(s):null;
const cents=s=>/^\d+(?:\.\d{1,2})?$/.test(s||'')&&Number.isSafeInteger(Math.round(Number(s)*100))?Math.round(Number(s)*100):null;
const storedCents=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
const sum=(rows,k)=>rows.reduce((n,x)=>n+x[k],0);
const overlap=(a,b)=>a.start<=b.end&&b.start<=a.end;
const fail=msg=>{throw Error(msg);};
const sameDaily=(a,b)=>JSON.stringify(Object.entries(a||{}).sort())===JSON.stringify(Object.entries(b||{}).sort());
export function parseOfficialDirectReport(csv,{directId,account,accountConfirmed,from,to,exVat,vatPercent,today}={}){
  directId=String(directId||'');account=String(account||'').trim();
  if(!/^\d+$/.test(directId)||!account||account.length>100||accountConfirmed!==true)fail('Подтвердите аккаунт и номер выбранной кампании по кабинету.');
  if(!isoDate(today)||!isoDate(from)||!isoDate(to)||from>to||to>today||from.slice(0,7)!=='2026-12'||to.slice(0,7)!=='2026-12'||vatPercent!==22||exVat!==true)fail('Для этого импорта требуется период декабря 2026 года, подтвержденный расход без НДС и ставка 22%.');
  const table=parseCsv(String(csv||'').replace(/^\uFEFF/,''),',').filter(r=>r.some(Boolean));
  if(table.length<2||JSON.stringify(table[0])!==JSON.stringify(header))fail('Неизвестный формат или заголовок официального CSV.');
  const rows=[], dates=new Set();let total=null;
  for(const [i,r] of table.slice(1).entries()){
    if(r.length!==header.length)fail('Неверное количество колонок: '+(i+2));
    if(r[0]==='Итого'){
      if(total||i!==table.length-2||r[1]||r[2])fail('Некорректная итоговая строка.');
      total={cost:cents(r[3]),clicks:integer(r[4]),impr:integer(r[8])};
      if(Object.values(total).some(v=>v==null))fail('Некорректный итог.');
      continue;
    }
    const date=parseDateRu(r[0]),cost=cents(r[3]),clicks=integer(r[4]),impr=integer(r[8]);
    if(!date||date<from||date>to||dates.has(date)||r[2]!==directId||!r[1]||cost==null||cost>10000000000||clicks==null||impr==null)fail('Неоднозначная или неподходящая строка '+(i+2)+': проверьте даты, кампанию и суммы.');
    dates.add(date);
    const incl=Math.round(cost*(100+vatPercent)/100);
    if(!Number.isSafeInteger(incl))fail('Сумма вне диапазона.');
    rows.push({date,cost, incl,clicks,impr});
  }
  if(!rows.length||!total||sum(rows,'cost')!==total.cost||sum(rows,'clicks')!==total.clicks||sum(rows,'impr')!==total.impr)fail('Строки CSV не сходятся с итогом. Ничего не меняем.');
  return {directId,account,from,to,vatPercent,rows:rows.sort((a,b)=>a.date.localeCompare(b.date)),costExVat:total.cost/100,costIncVat:sum(rows,'incl')/100,missingDates:eachDay(from,to).filter(d=>!dates.has(d))};
}
export function prepareDirectReconcile({csv,attestation,campaign,reports=[],links={},configuredAccount='',knownCampaignIds=[]}={}){
  const source=parseOfficialDirectReport(csv,attestation);
  const incomeId=campaign?.id,directId=source.directId;
  if(!incomeId||links[directId]!==incomeId||Object.entries(links).filter(([,v])=>v===incomeId).length!==1||!knownCampaignIds.map(String).includes(directId))fail('Нет однозначной связи выбранной кампании с кабинетом.');
  if(configuredAccount&&String(configuredAccount).trim().toLowerCase()!==source.account.toLowerCase())fail('Указанный аккаунт не совпадает с настройкой Client-Login.');
  const relevant=reports.filter(r=>r.campaignId===incomeId);
  const weeks=new Map();
  for(const row of source.rows){const w=weekStart(row.date);if(!weeks.has(w))weeks.set(w,[]);weeks.get(w).push(row);}
  const plans=[],blocked=[];
  for(const [week,rows] of weeks){
    const id=reportId(incomeId,week), matches=relevant.filter(r=>r.id===id);
    const previous=matches[0]||null, last=rows.at(-1).date, end=previous?.end>last?previous.end:last;
    const window={start:week,end};
    const reject=reason=>blocked.push({week,reason});
    if(matches.length>1||relevant.some(r=>r.id!==id&&overlap(r,window))){reject('Пересекающийся отчет — нужна ручная сверка');continue;}
    if(previous&&(previous.src!=='direct'||String(previous.directCampaignId)!==directId||previous.start!==week||!isoDate(previous.end)||previous.end>addDays(week,6)||previous.end<week||!previous.dailySpend||typeof previous.dailySpend!=='object'||Array.isArray(previous.dailySpend)||previous.sourceAccount&&previous.sourceAccount.toLowerCase()!==source.account.toLowerCase())){reject('Сохраненный отчет не подтвержден как точный по этой кампании и аккаунту');continue;}
    const old=previous?.dailySpend||{}, oldEntries=Object.entries(old);
    if(oldEntries.some(([date,v])=>!isoDate(date)||date<week||date>previous.end||storedCents(v)==null)||previous&&oldEntries.reduce((n,[,v])=>n+storedCents(v),0)!==storedCents(previous.spend)){reject('Сумма и дневные строки старого отчета не сходятся');continue;}
    const incoming=new Map(rows.map(r=>[r.date,r]));
    const needed=eachDay(previous?addDays(previous.end,1):week,end);
    if(needed.some(d=>!incoming.has(d))){reject('Нет явных строк за новый день периода (отсутствие не равно нулю)');continue;}
    const dailySpend={...old};
    for(const row of rows)dailySpend[row.date]=row.incl/100;
    const spend=Object.values(dailySpend).reduce((n,v)=>n+storedCents(v),0)/100;
    const full=eachDay(week,end).every(d=>incoming.has(d));
    const after={...(previous||{}),id,campaignId:incomeId,start:week,end,spend,dailySpend,src:'direct',directCampaignId:directId,sourceAccount:source.account,sourceVatPercent:source.vatPercent};
    if(full){after.clicks=sum(rows,'clicks');after.impressions=sum(rows,'impr');}
    const changed=!previous||previous.end!==end||previous.spend!==spend||!sameDaily(old,dailySpend);
    if(changed)plans.push({before:previous,after,delta:(storedCents(spend)-(storedCents(previous?.spend)||0))/100,metricsComplete:full});
  }
  return {source,plans,blocked,delta:plans.reduce((n,p)=>n+Math.round(p.delta*100),0)/100,previewOnly:true};
}
