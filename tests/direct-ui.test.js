import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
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
