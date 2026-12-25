// Узкая сверка расходов по официальному CSV Яндекс Директа. Только план, без записи.
import { reportId } from './parse.js';
import { parseDateRu } from './format.js';
import { addDays, eachDay, weekStart } from './calc.js';
const header=['День','Название кампании','№ Кампании','Расход, ₽','Клики','Конверсии','CR, %','CPA, ₽','Показы'];
const isoDate=s=>{const d=new Date(String(s)+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(String(s))&&!Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;};
const integer=s=>/^\d+$/.test(s||'')&&Number.isSafeInteger(Number(s))?Number(s):null;
const cents=s=>/^\d+(?:\.\d{1,2})?$/.test(s||'')&&Number.isSafeInteger(Math.round(Number(s)*100))?Math.round(Number(s)*100):null;
const storedCents=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
const safeTotal=values=>values.reduce((n,v)=>{if(!Number.isSafeInteger(v)||!Number.isSafeInteger(n+v))fail('Суммарные значения отчета вне диапазона.');return n+v;},0);
const sum=(rows,k)=>safeTotal(rows.map(x=>x[k]));
const normalizeAccount=value=>typeof value==='string'?value.trim().toLowerCase():null;
const overlap=(a,b)=>a.start<=b.end&&b.start<=a.end;
const fail=msg=>{throw Error(msg);};
const sameDaily=(a,b)=>JSON.stringify(Object.entries(a||{}).sort())===JSON.stringify(Object.entries(b||{}).sort());
// Строгий CSV: кавычки только целиком вокруг поля; двойная кавычка внутри — экранирование.
function strictCsv(text) {
  const rows=[];let row=[],field='',state='start';
  const pushField=()=>{row.push(field);field='';state='start';};
  const pushRow=()=>{pushField();if(row.some(Boolean))rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(state==='quoted'){
      if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else state='closed';}
      else field+=ch;
      continue;
    }
    if(ch===',' ){pushField();continue;}
    if(ch==='\n'){pushRow();continue;}
    if(ch==='\r'){if(text[i+1]!=='\n')fail('Некорректный перевод строки CSV.');i++;pushRow();continue;}
    if(state==='closed')fail('Лишние символы после закрывающей кавычки CSV.');
    if(ch==='"'){
      if(state!=='start')fail('Кавычка внутри неэкранированного поля CSV.');
      state='quoted';continue;
    }
    field+=ch;state='plain';
  }
  if(state==='quoted')fail('Незакрытая кавычка CSV.');
  if(row.length||field!==''||state!=='start')pushRow();
  return rows;
}
export function parseOfficialDirectReport(csv,{directId,account,accountConfirmed,from,to,exVat,vatPercent,today}={}){
  directId=String(directId||'');account=typeof account==='string'?account.trim():'';
  if(!/^\d+$/.test(directId)||!account||account.length>100||accountConfirmed!==true)fail('Подтвердите аккаунт и номер выбранной кампании по кабинету.');
  if(!isoDate(today)||!isoDate(from)||!isoDate(to)||from>to||to>today||from.slice(0,7)!=='2026-12'||to.slice(0,7)!=='2026-12'||vatPercent!==22||exVat!==true)fail('Для этого импорта требуется период декабря 2026 года, подтвержденный расход без НДС и ставка 22%.');
  const table=strictCsv(String(csv||'').replace(/^\uFEFF/,''));
  if(table.length<2||JSON.stringify(table[0])!==JSON.stringify(header))fail('Неизвестный формат или заголовок официального CSV.');
  // Report Wizard can export multiple campaigns with a single leading or trailing
  // grand total. Validate the entire unmodified file before selecting by exact ID.
  const all=[], keys=new Set(), campaignIds=new Set();let total=null;
  for(const [i,r] of table.slice(1).entries()){
    if(r.length!==header.length)fail('Неверное количество колонок: '+(i+2));
    if(r[0]==='Итого'){
      if(total||(i!==0&&i!==table.length-2)||r[1]||r[2])fail('Некорректная итоговая строка.');
      total={cost:cents(r[3]),clicks:integer(r[4]),conversions:integer(r[5]),impr:integer(r[8])};
      if(Object.values(total).some(v=>v==null))fail('Некорректный итог.');
      continue;
    }
    const date=parseDateRu(r[0]),id=r[2],cost=cents(r[3]),clicks=integer(r[4]),conversions=integer(r[5]),impr=integer(r[8]);
    const key=id+'|'+date;
    if(!date||date<from||date>to||keys.has(key)||!/^\d+$/.test(id)||!r[1].trim()||cost==null||cost>10000000000||clicks==null||conversions==null||impr==null)fail('Неоднозначная или неподходящая строка '+(i+2)+': проверьте даты, кампанию и суммы.');
    keys.add(key); campaignIds.add(id);
    const incl=Math.round(cost*(100+vatPercent)/100);
    if(!Number.isSafeInteger(incl))fail('Сумма вне диапазона.');
    all.push({id,date,cost,incl,clicks,conversions,impr});
  }
  // The historical aggregate conversions are validated ONLY as a CSV checksum.
  // Never expose or feed them into purchase or income calculations.
  if(!all.length||!total||['cost','clicks','conversions','impr'].some(k=>sum(all,k)!==total[k]))fail('Строки CSV не сходятся с итогом. Ничего не меняем.');
  const rows=all.filter(r=>r.id===directId).map(({date,cost,incl,clicks,impr})=>({date,cost,incl,clicks,impr}));
  if(!rows.length)fail('В файле нет строк выбранной кампании. Данные не изменены.');
  const dates=new Set(rows.map(r=>r.date));
  return {directId,account,from,to,vatPercent,rows:rows.sort((a,b)=>a.date.localeCompare(b.date)),
    costExVat:sum(rows,'cost')/100,costIncVat:sum(rows,'incl')/100,
    fileTotal:{campaigns:campaignIds.size,rows:all.length,costExVat:total.cost/100,costIncVat:sum(all,'incl')/100},
    missingDates:eachDay(from,to).filter(d=>!dates.has(d))};
}
export function prepareDirectReconcile({csv,attestation,campaign,reports=[],links={},configuredAccount='',knownCampaignIds=[]}={}){
  const source=parseOfficialDirectReport(csv,attestation);
  const incomeId=campaign?.id,directId=source.directId;
  if(!incomeId||links[directId]!==incomeId||Object.entries(links).filter(([,v])=>v===incomeId).length!==1||!knownCampaignIds.map(String).includes(directId))fail('Нет однозначной связи выбранной кампании с кабинетом.');
  if(configuredAccount&&normalizeAccount(configuredAccount)!==normalizeAccount(source.account))fail('Указанный аккаунт не совпадает с настройкой Client-Login.');
  const relevant=reports.filter(r=>r.campaignId===incomeId);
  const weeks=new Map();
  for(const row of source.rows){const w=weekStart(row.date);if(!weeks.has(w))weeks.set(w,[]);weeks.get(w).push(row);}
  const plans=[],blocked=[],included=[];
  for(const [week,rows] of weeks){
    const id=reportId(incomeId,week), matches=relevant.filter(r=>r.id===id);
    const previous=matches[0]||null, last=rows.at(-1).date, end=previous?.end>last?previous.end:last;
    const window={start:week,end};
    const reject=reason=>blocked.push({week,reason});
    if(matches.length>1||relevant.some(r=>r.id!==id&&overlap(r,window))){reject('Пересекающийся отчет — нужна ручная сверка');continue;}
    if(previous&&(previous.src!=='direct'||String(previous.directCampaignId)!==directId||previous.start!==week||!isoDate(previous.end)||previous.end>addDays(week,6)||previous.end<week||!previous.dailySpend||typeof previous.dailySpend!=='object'||Array.isArray(previous.dailySpend)||previous.sourceAccount!=null&&previous.sourceAccount!==''&&normalizeAccount(previous.sourceAccount)!==normalizeAccount(source.account))){reject('Сохраненный отчет не подтвержден как точный по этой кампании и аккаунту');continue;}
    const old=previous?.dailySpend||{}, oldEntries=Object.entries(old);
    if(oldEntries.some(([date,v])=>!isoDate(date)||date<week||date>previous.end||storedCents(v)==null)||previous&&safeTotal(oldEntries.map(([,v])=>storedCents(v)))!==storedCents(previous.spend)){reject('Сумма и дневные строки старого отчета не сходятся');continue;}
    const incoming=new Map(rows.map(r=>[r.date,r]));
    const dailySpend={...old};
    for(const row of rows)dailySpend[row.date]=row.incl/100;
    const dates=eachDay(week,end);
    if(dates.some(d=>!Object.hasOwn(dailySpend,d))){reject('Нет явных строк за один или несколько дней периода (отсутствие не равно нулю)');continue;}
    const spend=safeTotal(Object.values(dailySpend).map(storedCents))/100;
    const full=dates.every(d=>incoming.has(d));
    if(previous?.sourceVatPercent!=null&&previous.sourceVatPercent!==source.vatPercent&&!full){reject('Ставка НДС прежнего отчета отличается; для замены нужен полный период');continue;}
    const after={...(previous||{}),id,campaignId:incomeId,start:week,end,spend,dailySpend,src:'direct',directCampaignId:directId,sourceAccount:source.account};
    if(full||previous?.sourceVatPercent===source.vatPercent)after.sourceVatPercent=source.vatPercent;
    if(full){after.clicks=sum(rows,'clicks');after.impressions=sum(rows,'impr');}
    const metricsChanged=full&&(!previous||previous.clicks!==after.clicks||previous.impressions!==after.impressions);
    const changed=!previous||previous.end!==end||previous.spend!==spend||!sameDaily(old,dailySpend)||metricsChanged||(full&&previous?.sourceVatPercent!==source.vatPercent);
    included.push(...rows);
    if(changed)plans.push({before:previous,after,delta:(storedCents(spend)-(storedCents(previous?.spend)||0))/100,metricsComplete:full,metricsChanged});
  }
  return {source,plans,blocked,reconciled:{rows:included.length,weeks:weeks.size-blocked.length,costExVat:sum(included,'cost')/100,costIncVat:sum(included,'incl')/100},delta:safeTotal(plans.map(p=>Math.round(p.delta*100)))/100,previewOnly:true};
}
