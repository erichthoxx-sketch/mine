// Предпросмотр официального CSV: без кнопки записи, пока все писатели отчетов не используют общий CAS.
import { prepareDirectReconcile } from '../direct-reconcile.js';
import { esc,openSheet,toast } from '../ui.js';
import { rub,fmtDate } from '../format.js';
// Сохраненные метрики могут быть произвольного типа; не подставляем их в HTML как разметку.
const metricText=value=>esc(Number.isSafeInteger(value)&&value>=0?String(value):typeof value==='string'&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?value:'—');
export function reconcileMetricDiff(plan){
  if(!plan.metricsComplete)return '<span class="sub">показы и клики не пересчитаны</span>';
  if(!plan.metricsChanged)return '';
  return `<span class="sub">показы: ${metricText(plan.before?.impressions)} → ${metricText(plan.after?.impressions)}; клики: ${metricText(plan.before?.clicks)} → ${metricText(plan.after?.clicks)}</span>`;
}

export function directReconcilePreview(app,incomeId){
  const c=app.ctx(),openedUid=app.store.user?.uid,campaign=c.campaigns.find(k=>k.id===incomeId);
  const links=c.settings.direct?.links||{},ids=Object.keys(links).filter(id=>links[id]===incomeId);
  if(ids.length!==1||!campaign){toast('Нет однозначной связи с кампанией Яндекса');return;}
  const directId=ids[0],configuredAccount=c.settings.direct?.clientLogin||'';
  openSheet('Сверка расходов Яндекс Директа',`
    <p class="small muted">Только предварительная сверка, без изменения отчетов и настроек рекламы. Выбрана связанная кампания № ${esc(directId)}.</p>
    <label>Официальная выгрузка CSV</label><input type="file" name="csv" accept=".csv,text/csv" required>
    <label>Логин в кабинете Яндекса, из которого скачан отчет</label><input name="account" value="${esc(configuredAccount)}" required maxlength="100">
    <div class="f2"><div><label>Период с</label><input name="from" type="date" required></div><div><label>по</label><input name="to" type="date" required max="${c.today}"></div></div>
    <label class="row"><input name="confirmAccount" type="checkbox" required>Подтверждаю аккаунт и номер кампании в исходном кабинете</label>
    <label class="row"><input name="confirmVat" type="checkbox" required>Выгрузка без НДС, ставка для декабря 2026 года 22%</label>`,async fd=>{
    if(app.store.user?.uid!==openedUid){toast('Аккаунт изменился — откройте сверку заново.');return false;}
    try{
      const file=fd.get('csv');
      if(!file?.arrayBuffer||file.size>2e6)throw Error('Выберите официальный CSV до 2 МБ.');
      const csv=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(app.store.user?.uid!==openedUid)throw Error('Аккаунт изменился — откройте сверку заново.');
      const latest=app.ctx(),main=(latest.data.d_snap||[]).find(x=>x.id==='main'&&!x.sandbox);
      const p=prepareDirectReconcile({csv,attestation:{directId,account:fd.get('account'),accountConfirmed:fd.get('confirmAccount')==='on',from:fd.get('from'),to:fd.get('to'),exVat:fd.get('confirmVat')==='on',vatPercent:22,today:latest.today},
        campaign:latest.campaigns.find(k=>k.id===incomeId),reports:latest.data.reports,links:latest.settings.direct?.links||{},configuredAccount:latest.settings.direct?.clientLogin||'',knownCampaignIds:(main?.campaigns||[]).map(k=>k.id)});
      openSheet('Предпросмотр сверки',`<p>Кампания № ${esc(p.source.directId)} · аккаунт ${esc(p.source.account)} · ${fmtDate(p.source.from)}–${fmtDate(p.source.to)}</p>
      <p>Весь файл (кампаний: ${p.source.fileTotal.campaigns}): ${rub(p.source.fileTotal.costExVat)} без НДС / ${rub(p.source.fileTotal.costIncVat)} с НДС. Выбранная кампания: ${rub(p.source.costExVat)} без НДС / ${rub(p.source.costIncVat)} с НДС (округление каждой дневной строки). Только прошедшие сверку недели (${p.reconciled.weeks}): ${rub(p.reconciled.costExVat)} без НДС / ${rub(p.reconciled.costIncVat)} расчет с НДС. Предлагаемое изменение расхода: ${rub(p.delta)}.</p>
      <p class="small muted">Дней без строк: ${p.source.missingDates.length} (не считаются нулем). Конверсии CSV не используются как покупки.</p>
      <div class="scroll"><table><tr><th>Отчет</th><th>Было</th><th>Стало</th><th>Разница</th></tr>${p.plans.map(x=>`<tr><td>${fmtDate(x.after.start)}–${fmtDate(x.after.end)}${reconcileMetricDiff(x)}</td><td>${x.before?rub(x.before.spend):'—'}</td><td>${rub(x.after.spend)}</td><td>${rub(x.delta)}</td></tr>`).join('')}</table></div>
      ${p.blocked.map(x=>`<p class="small warnc">${fmtDate(x.week)}: ${esc(x.reason)}</p>`).join('')}
      <p class="hint">Это сравнение с текущим снимком базы. Для записи нужна свежая серверная сверка и защита от параллельного импорта. Данные не изменены.</p>`,null);
    }catch(error){openSheet('Сверка не выполнена',`<div class="alert bad" role="alert">${esc(error.message||error)}</div><p>Данные не изменены.</p>`,null);}
    return false;
  },{submitText:'Проверить без записи'});
}
