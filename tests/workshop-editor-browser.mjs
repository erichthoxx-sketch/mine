import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const root=process.cwd();
const server=createServer(async(req,res)=>{
 try{
 const p=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!p.startsWith(root+'/'))throw Error('bad path');
 res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html;charset=utf-8','.json':'application/json'})[extname(p)]||'application/octet-stream');
 res.end(await readFile(p));
 }catch{res.statusCode=404;res.end('not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const {port}=server.address();
 const p=spawn('google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+port+'/tests/workshop-editor-browser.html']);
 let out='',err='';
 p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
 const code=await new Promise((r,j)=>{p.once('error',j);p.once('close',r);});
 assert.equal(code,0,err.slice(-2000));
 assert.match(out,/<pre id="result">PASS<\/pre>/,out.slice(0,3000));
 console.log('Workshop browser regression passed');
}finally{server.close();}
