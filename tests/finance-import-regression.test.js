import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthFinance, litnetMoneyByMonth, manualSaleRow, safeSalesImport } from '../js/calc.js';
import { financialLedger } from '../js/sales-integrity.js';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const storeSource = source('js/store.js');
const method = storeSource.slice(storeSource.indexOf('  async prepareSalesImport()'), storeSource.indexOf('  async _write(coll', storeSource.indexOf('  async prepareSalesImport()')));
const realSetTimeout = setTimeout;
const Store = new Function('setTimeout', 'clearTimeout', 'navigator', 'return class {' + method + '}')(
  (fn, ms) => realSetTimeout(fn, Math.max(1, ms / 1000)), clearTimeout, { onLine: true }
);
const snap = name => ({metadata:{fromCache:false, hasPendingWrites:false}, docs:[{id:name, data:()=>({x:1})}]});
const hang = () => new Promise(()=>{});
function mock(get) {
  const x = new Store(); let i = 0;
  Object.assign(x, { user:{uid:'original'}, data:{sales:['old'], books:['old']}, loaded:{sales:true, books:true}, pending:{}, sync:'ok', emit(){} });
  x.F = { collection: (_db, ...path) => path.at(-1), getDocsFromServer: name => get(name, i++, x) };
  return x;
}
test('CSV preflight times out on stalled retries and leaves both data collections intact', async () => {
  const x = mock((name, i) => i < 2 ? Promise.reject(new Error('server unavailable')) : hang());
  await assert.rejects(x.prepareSalesImport(), /Не удалось сверить/);
  assert.deepEqual(x.data, {sales:['old'], books:['old']});
});
test('CSV preflight succeeds after a transient server error', async () => {
  const x = mock((name, i) => i < 2 ? Promise.reject(new Error('server unavailable')) : Promise.resolve(snap(name)));
  await x.prepareSalesImport();
  assert.deepEqual(x.data, {sales:[{id:'sales',x:1}], books:[{id:'books',x:1}]});
});
test('CSV preflight rejects unconfirmed snapshots rather than using old loaded flags', async () => {
  const x = mock(name => Promise.resolve({...snap(name), metadata:{fromCache:true}}));
  await assert.rejects(x.prepareSalesImport(), /неподтвержденные/);
  assert.deepEqual(x.data, {sales:['old'], books:['old']});
});
test('CSV preflight refuses changed account and pending writes', async () => {
  for (const change of [x=>{x.user.uid='changed';},x=>{x.pending.sales=true;},x=>{x.pending.books=true;}]) {
    const x = mock((name,i,o)=>{change(o);return Promise.resolve(snap(name));});
    await assert.rejects(x.prepareSalesImport(), /Аккаунт изменился|сохраняются/);
    assert.deepEqual(x.data, {sales:['old'], books:['old']});
  }
});
test('Finance totals across platforms but Litnet fees and payout exclude Litgorod', () => {
  const row = {date:'2026-12-24',book:'Тест',kind:'sale',qty:1,gross:100};
  const sales = [manualSaleRow({...row,royalty:70}),manualSaleRow({...row,royalty:50,platform:'Литгород'})];
  const ctx = {sales,legacyDays:[],spend:{},discounts:{},months:{'2026-12':{rocketFee:5}},settings:{taxRate:4}};
  const f = monthFinance('2026-12',{...ctx,litnet:litnetMoneyByMonth(sales)});
  assert.equal(f.royalty,120); assert.equal(f.gross,200);
  assert.equal(f.litnetFee,30); assert.equal(f.payoutExpected,65); assert.equal(f.tax,8); assert.equal(f.net,107);
  assert.match(source('js/app.js'), /fin:\s*\(m\).*?monthFinance\(m,.*?litnet:\s*c\.litnetMoney/);
});
test('CSV preview failure has persistent no-write error sheet', () => {
  const src = source('js/views/data.js');
  const ready = src.slice(src.indexOf('async function salesReady()'), src.indexOf('async function saveImportHistory'));
  assert.match(ready, /openSheet\('Импорт не выполнен'/);
  assert.match(ready, /Данные не изменены/);
  assert.match(ready, /return false;/);
});
