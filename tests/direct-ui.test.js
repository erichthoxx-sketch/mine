import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {renderDecisionCard} from '../direct/js/views/decisions.js';
const root=fileURLToPath(new URL('../direct/js/',import.meta.url));
test('Директ: синтаксис всех модулей интерфейса и приложения',()=>{
 for(const dir of [root,join(root,'views')]) for(const name of readdirSync(dir).filter(x=>x.endsWith('.js'))) {
   const r=spawnSync(process.execPath,['--check',join(dir,name)],{encoding:'utf8'});
   assert.equal(r.status,0,name+': '+r.stderr);
 }
});
test('Центр решений: разметка, экранирование, приоритеты, отсутствие кнопок записи',()=>{
 const D={items:[{cid:1,name:'<script>test</script>',priority:0,title:'Проверить учет цели',reason:'Нет данных'}],pace:null,parallel:[],reviews:[]};
 const html=renderDecisionCard(D);
 assert.match(html,/Центр решений/);assert.match(html,/Требуют проверки: 1/);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.doesNotMatch(html,/data-act="d.do"|data-act="pq.yes"/);
 assert.match(renderDecisionCard({...D,items:[]}),/Нет срочных действий/);
});

test('Изолированная сборка всех приложений: Директ, Мастерская, Доходы и Freitag AI',()=>{
 const repo=fileURLToPath(new URL('../',import.meta.url)), out=mkdtempSync(join(tmpdir(),'freitag-build-'));
 try {
   const r=spawnSync('bash',['scripts/build-apps.sh','vtestdirect',out],{cwd:repo,encoding:'utf8'});
   assert.equal(r.status,0,r.stderr||r.stdout);
   for(const path of ['direct/index.html','workshop/index.html','ai/index.html','index.html','vtestdirect/direct/js/views/decisions.js','vtestdirect/direct/js/decisions.js']) assert.ok(existsSync(join(out,path)),path);
   assert.match(readFileSync(join(out,'direct/index.html'),'utf8'),/vtestdirect\/direct\/js\/app\.js/);
 } finally {rmSync(out,{recursive:true,force:true});}
});


test('Директ проверяет обновление открытой страницы и не перезагружает окно поверх формы',()=>{
 const html=readFileSync(fileURLToPath(new URL('../direct/index.html',import.meta.url)),'utf8');
 assert.match(html,/setInterval\(check, 60000\)/);
 assert.match(html,/dialog\[open\]/);
 assert.match(html,/__app\.ui\.busy/);
 assert.match(html,/directVersionAttempt:/);
 assert.match(html,/html\.indexOf\('\/' \+ v \+ '\/direct\/js\/app\.js'\)/);
});
