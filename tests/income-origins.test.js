import { test } from 'node:test';
import assert from 'node:assert/strict';
import { incomeForSync } from '../js/ai-autosync.js';

const demo = () => ({
  sales: [{ id: 's', date: '2026-03-16', kind: 'sale', book: 'Пример', price: 100, qty: 1, royalty: 67 }],
  campaigns: [{ id: 'a', channel: 'own', partnerId: 'private-link' }],
  reports: [{ campaignId: 'a', start: '2026-03-16', end: '2026-03-16', spend: 14 }],
  w_links: [{ id: 'private-link', kind: 'target', showIncome: true, name: 'private-name' }]
});
const source = d => incomeForSync(d, '', true)?.campaignOrigins;

test('Признак отделён от карточек, исходный снимок и суммы сохранены', () => {
  const d = demo(), before = structuredClone(d);
  const { campaignOrigins, ...values } = incomeForSync(d, '', true);
  assert.deepEqual(campaignOrigins, ['separate']);
  assert.deepEqual(values, incomeForSync(d, ''));
  assert.deepEqual(d, before);
  assert.doesNotMatch(JSON.stringify(values), /private-link|private-name|partnerId|w_links|showIncome/);
  assert.equal(incomeForSync(d, '', 1).campaignOrigins, undefined);
});

test('Директ имеет приоритет, даже когда его привязали к обычной кампании', () => {
  for (const change of [
    d => d.campaigns[0].src = 'direct', d => d.reports[0].source = 'direct',
    d => d.reports[0].src = 'direct', d => d.reports[0].directCampaignId = 29,
    d => d.settings = { direct: { links: { '29': 'a' } } },
    d => d.reports.push({ campaignId: 'a', src: 'direct' }),
    d => d.campaigns[0].id = d.reports[0].campaignId = 'direct_29'
  ]) {
    const d = demo();
    change(d);
    assert.deepEqual(source(d), ['direct']);
  }
});

test('Назначение и видимость обязательны, сомнительный источник остаётся неизвестным', () => {
  for (const change of [
    d => delete d.campaigns[0].partnerId, d => d.w_links[0].showIncome = false,
    d => d.w_links[0].kind = 'other', d => d.w_links.push(d.w_links[0]),
    d => d.campaigns.push(d.campaigns[0]), d => d.reports[0].src = 'unknown',
    d => d.settings = { direct: { links: [] } }, d => d.reports[0].cid = 29,
    d => d.reports = Array(1500).fill(d.reports[0])
  ]) {
    const d = demo();
    change(d);
    assert.equal(source(d), undefined);
  }
  const d = demo();
  d.campaigns.push({ id: 'b' }, { id: 'direct_29' });
  assert.deepEqual(source(d), ['separate', null, 'direct']);
});
