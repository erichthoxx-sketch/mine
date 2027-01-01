import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const code=name=>readFileSync(new URL('../direct/js/'+name,import.meta.url),'utf8')
test('Директ 2.0.0 · рабочий вход не загружает команды изменения и фоновые отправки',()=>{
  const entry=code('app.js'),js=code('read-v2.js')
  assert.match(entry,/import \{ startReader \} from '\.\/read-v2\.js'/)
  assert.match(js,/только чтение/i)
  assert.match(js,/Недоступно/)
  assert.match(js,/\/live\/json\/v5\/reports/)
  assert.doesNotMatch(js+entry,/\.saveSettings\(|\.put\(|\.putMany\(|\.patch\(|\.removeMany\(|\.signUp\(|\/sync\/direct-access|\/nika\/|startAiAutoSync|syncWatch|autoMarketMail|sourceMappingURL/)
  assert.doesNotMatch(entry,/location\.search|reload\(|sync\.js|views\/|settings\.js|api\.js/)
})
