// Same-origin entry for the private OSI owner service. No secrets, DB or data in this public repo.
const ORIGIN='https://codex-freitag-aitunnel.freitag-ai-test.pages.dev';
const BASE='/ai/workbench';
const error=(status,message)=>Response.json({error:message},{status,headers:{'cache-control':'private, no-store'}});
export async function onRequest({request,env}) {
  const u=new URL(request.url);
  if(u.origin!==ORIGIN || !(u.pathname===BASE||u.pathname.startsWith(BASE+'/')))return error(404,'Not found');
  if(!['GET','POST'].includes(request.method))return error(405,'Method not allowed');
  if(request.headers.has('authorization'))return error(403,'Owner session required');
  if(request.method==='POST'&&request.headers.get('origin')!==ORIGIN)return error(403,'Origin required');
  const binding=env.FREITAG_WORKBENCH_GATEWAY;
  if(!binding||typeof binding.fetch!=='function')return error(503,'Центр временно недоступен. Чаты сохранены.');
  try {return await binding.fetch(request);} catch {return error(502,'Центр временно недоступен. Чаты сохранены.');}
}
