// Метрика только в публичном плеере: локальные события без параметров читателя.
const kind = 'freitag-vn-v1';
const names = new Map([
  ['start','vn_start'], ['first_choice','vn_first_choice'],
  ['finish','vn_finish'], ['chapter_open','vn_read'], ['resume',null]
]);
const sides = new Set(['margo','roman']);
// Устанавливается ДО единственного игрового script, иначе старт теряется до iframe.load.
const marker = '\n<script>\n"use strict";';
const bootstrap = '<script>(' + function(){
  const allowed = new Set(['start','resume','first_choice','finish','chapter_open']);
  if(window.parent===window || !/^https?:\/\//.test(location.origin))return;
  window.addEventListener('vysotka',e=>{
    const d=e.detail;
    if(!d || !allowed.has(d.name) || !['margo','roman'].includes(d.pov))return;
    window.parent.postMessage({kind:'freitag-vn-v1',name:d.name,pov:d.pov},location.origin);
  });
}.toString() + ')();</script>';
export async function trackedEpisodeBlob(blob){
  const html=await blob.text();
  const i=html.indexOf(marker);
  // При неизвестной версии безопасно сохранить игру без новых событий.
  if(i<0 || html.indexOf(marker,i+1)>=0)return blob;
  return new Blob([html.slice(0,i),bootstrap,html.slice(i)],{type:blob.type});
}
export function attachEpisodeGoals(win,frame,goal,active){
  const seen=new Set();
  let gameSeen=false;
  const receive = e=>{
    if(!active() || e.origin!==win.location.origin || !frame.contentWindow || e.source!==frame.contentWindow)return;
    const d=e.data;
    if(!d || typeof d!=='object' || Object.keys(d).length!==3 ||
       d.kind!==kind || !names.has(d.name) || !sides.has(d.pov))return;
    if(d.name==='start'||d.name==='resume')gameSeen=true;
    if(!gameSeen)return; // прямой #book не является переходом из игры
    const id=names.get(d.name);
    if(!id || seen.has(id))return;
    seen.add(id);
    try{goal(id)}catch{} // аналитика не должна ломать сюжет
  };
  win.addEventListener('message',receive);
  return ()=>win.removeEventListener('message',receive);
}
