import {esc} from '../../../js/ui.js';
import {rub, num, fmtShort} from '../../../js/format.js';
import {outageSet, weekStart} from '../../../js/calc.js';
import {logOf, demo} from '../demo.js';
import {decisionCenter} from '../decisions.js';
const cash = v => v==null?'—':rub(v,0);
export function decisionsOf(a,M) {
  return decisionCenter({rows:M.rows,main:M.main,stats:M.stats,today:M.c.today,
    plan:M.c.settings.direct?.weeklyPortfolio?.[weekStart(M.c.today)],metrika:M.m,skip:outageSet(M.c.data.days || []),log:logOf(a)||[]});
}
export function decisionCard(a,M,D=null) {
  if(demo.on || M.c.settings.direct?.sandbox || a.ui.busy || M.stats.detailsPending || !M.stats.spendTo || M.stats.spendTo<M.c.today) return '';
  const data=D||decisionsOf(a,M);
  if(!data.pace&&!data.parallel.length&&!data.reviews.length&&data.items.every(x=>x.priority===0&&/учет цели|отчет о расходах/.test(x.title)))return '';
  return renderDecisionCard(data);
}
export function renderDecisionCard(D) {
  const line=x=>'<div class="item"><div class="row between"><b class="'+(x.priority===0?'down':x.priority===1?'warnc':'')+'">'+esc(x.title)+'</b>'+
    (x.cid!=null?'<button class="small-btn" data-act="go" data-to="/c/'+esc(x.cid)+'">Кампания</button>':'')+'</div>'+
    (x.name?'<div class="small muted">'+esc(x.name)+'</div>':'')+'<p class="small" style="margin:4px 0">'+esc(x.reason)+'</p>'+
    (x.evidence?'<div class="small muted">7 полных дней · '+esc(x.evidence.metric)+': '+num(x.evidence.count)+' · цена '+cash(x.evidence.cpa)+(x.evidence.target!=null?' / цель '+cash(x.evidence.target)+' с НДС':'')+(x.evidence.delta!=null&&x.evidence.before?.count>=5&&x.evidence.count>=5?' · раньше '+rub(x.evidence.before.cpa,2)+' · '+(x.evidence.delta>0?'+':'')+x.evidence.delta+'%':'')+'</div>':'')+'</div>';
  const status={wait:'Наблюдение',unknown:'Недостаточно надежных данных',mixed:'Несколько изменений: отдельно не оценить',few:'Мало событий',observed:'Наблюдаемая динамика (не доказательство причинности)'};
  const reviews=D.reviews.map(x=>'<div class="item"><b>'+esc(x.title)+'</b><div class="small muted">'+esc(status[x.status])+(x.status==='wait'?' до '+fmtShort(x.ready):'')+'</div>'+
    (x.before&&x.after?'<div class="small">'+esc(x.metric)+': '+cash(x.before.cpa)+' → '+cash(x.after.cpa)+' · событий '+num(x.before.count)+' → '+num(x.after.count)+(x.delta!=null?' · '+(x.delta>0?'+':'')+x.delta+'%':'')+'</div>':'')+'</div>').join('');
  const urgent=D.items.filter(x=>x.priority<=1).length;
  return '<div class="card"><div class="row between"><h2 style="margin:0">Центр решений</h2><span class="small '+(urgent?'warnc':'muted')+'">'+(urgent?'Требуют проверки: '+urgent:'Нет срочных действий')+'</span></div> '+
    (D.pace?'<p class="small">Прогноз расхода до воскресенья: <b>'+cash(D.pace.projection)+'</b> · '+cash(D.pace.rate)+'/день по '+D.pace.elapsed+' полным дням. Без обещания открутки.</p>':'<p class="small muted">Прогноз: после двух полных дней недели.</p>')+
    '<div class="list">'+(D.items.slice(0,3).map(line).join('')||'<p class="small muted">Нет активных кампаний.</p>')+'</div>'+
    (D.items.length>3?'<details class="d-more"><summary>Еще '+(D.items.length-3)+' решений</summary><div class="list">'+D.items.slice(3).map(line).join('')+'</div></details>':'')+
    (D.parallel.length?'<details class="d-more"><summary>Параллельные кампании по книгам</summary>'+D.parallel.map(g=>'<div class="item"><b>'+esc(g.title)+'</b>'+g.campaigns.map(c=>'<div class="small muted">'+esc(c.name)+' · '+(c.kind==='buy'?'покупка':c.kind==='lib'?'библиотека':'цель не определена')+'</div>').join('')+'</div>').join('')+'<p class="small muted">Общая посадочная страница не доказывает пересечение аудитории; события разных целей не складываем.</p></details>':'')+
    '<details class="d-more"><summary>Проверка ранее принятых решений ('+D.reviews.length+')</summary><div class="list">'+(reviews||'<p class="small muted">Пока нет проверенных изменений из рекомендаций.</p>')+'</div></details></div>';
}
