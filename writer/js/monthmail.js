// Monthly email: wait for the server-backed collections and take a fresh snapshot at send time.
import {mailSvc} from './views/mail.js';
import {prevMonth,monthSummary,monthLetter,monthDataReady} from './monthcalc.js';
let armed=false;
export function autoMonthMail(app){
  if(armed||typeof window==='undefined'||!monthDataReady(app.store))return;
  const uid=app.store.user.uid, initial=app.ctx(),month=prevMonth(initial.today);
  if(initial.settings.monthMailed===month||!(initial.data.w_books||[]).length)return;
  armed=true;
  const same=()=>app.store.user?.uid===uid&&monthDataReady(app.store)&&prevMonth(app.ctx().today)===month;
  const send=async()=>{
    if(!same())return;
    for(let i=0;i<10&&!mailSvc().v;i++)await new Promise(r=>setTimeout(r,1000));
    const m=mailSvc();
    if(!m.ready||m.v<8||!same())return;
    // Don't retain the context captured before waiting for mail/configuration.
    const c=app.ctx();
    if(c.settings.monthMailed===month)return;
    const s=monthSummary(c.data,month,c.today);
    if(!s.income&&!s.chars&&!s.chapters)return;
    const L=monthLetter(s),r=await m.call({op:'note',subject:L.subject,text:L.text});
    if(r?.ok&&app.store.user?.uid===uid)await app.store.saveSettings({monthMailed:month});
  };
  setTimeout(async()=>{
    try{
      if(navigator.locks)await navigator.locks.request('workshop-month-mail:'+uid+':'+month,{ifAvailable:true},async lock=>{if(lock)await send();});
      else await send();
    }catch(e){console.warn('Итог месяца:',e);}
    finally{armed=false;}
  },15000);
}
