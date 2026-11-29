import { test } from 'node:test';
import assert from 'node:assert/strict';
import { report } from '../direct/js/api.js';
import { compareAttribution, campaignLanding, sameLandingCampaigns, repeatedTags } from '../direct/js/attribution.js';

const settings = { direct: { proxy: 'https://example.workers.dev' }, directToken: 'test' };
const params = { name: 'compare', fields: ['CampaignId', 'Cost', 'Conversions'], goals: [9], attributionModels: ['LSCCD', 'AUTO'], preserveMissingConversions: true };
test('Две модели запрашиваются одновременно, отдельно; пустая ячейка не ноль', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, req) => {
    const p = JSON.parse(req.body).params;
    assert.deepEqual(p.AttributionModels, ['LSCCD', 'AUTO']);
    return new Response('CampaignId\tCost\tConversions_9_LSCCD\tConversions_9_AUTO\n7\t100\t0\t--\n');
  });
  const rows = await report(settings, params);
  const result = compareAttribution(rows, 7, [9]);
  assert.equal(result.cost, 100);
  assert.deepEqual(result.models.LSCCD['9'], { count: 0, cpa: null });
  assert.deepEqual(result.models.AUTO['9'], { count: null, cpa: null });
});
test('Отсутствующий столбец модели — ошибка, не ноль покупок', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('CampaignId\tCost\tConversions_9_LSCCD\n7\t100\t1\n'));
  await assert.rejects(report(settings, params), /отсутствуют запрошенные столбцы/);
});
test('Отчёт другой кампании не входит в итог, модели не складываются', () => {
  const r = compareAttribution([{ CampaignId: 7, Cost: 100, Conversions_9_LSCCD: 2, Conversions_9_AUTO: 4 }, { CampaignId: 8, Cost: 900, Conversions_9_AUTO: 99 }], 7, [9]);
  assert.equal(r.cost, 100); assert.equal(r.models.LSCCD['9'].cpa, 50); assert.equal(r.models.AUTO['9'].cpa, 25);
  assert.equal(compareAttribution([], 7, [9]).models.AUTO['9'].count, null);
});
test('Книга определяется по точному номеру, смешанная кампания не привязывается', () => {
  const camps = [{ id: 1, state: 'ON', track: 'utm_litref=same' }, { id: 2, state: 'ON', track: 'utm_litref=same' }, { id: 3, state: 'ON' }, { id: 4, state: 'ARCHIVED' }, { id: 5, state: 'ON' }];
  const ads = [{ cid: 1, href: 'https://litnet.com/ru/book/first-b639097' }, { cid: 2, href: 'https://litnet.com/ru/reader/first-b639097?c=1' }, { cid: 3, href: 'https://litnet.com/ru/book/first-b639097' }, { cid: 3, href: 'https://litnet.com/ru/book/second-b999999' }, { cid: 4, href: 'https://litnet.com/ru/book/first-b639097' }, { cid: 5, href: 'https://other.example/ru/book/first-b639097' }];
  assert.equal(campaignLanding(camps[2], ads), null);
  assert.deepEqual(sameLandingCampaigns('639097', camps, ads).map(x => x.id), [1, 2]);
  assert.deepEqual(repeatedTags(camps, ads), ['same']);
});
