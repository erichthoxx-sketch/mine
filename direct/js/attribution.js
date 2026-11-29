// Независимая диагностика: модели не суммируем, ноль не подменяет отсутствие данных.
export const ATTRIBUTION_MODELS = ['LSCCD', 'AUTO'];

export function compareAttribution(rows = [], campaignId, goalIds = []) {
  const mine = rows.filter((r) => String(r.CampaignId) === String(campaignId));
  const nonnegative = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const sum = (field) => mine.length && mine.every((r) => nonnegative(r[field]))
    ? mine.reduce((a, r) => a + r[field], 0) : null;
  const cost = sum('Cost');
  const models = Object.fromEntries(ATTRIBUTION_MODELS.map((model) => [model, Object.fromEntries(goalIds.map((id) => {
    const count = sum('Conversions_' + id + '_' + model);
    return [String(id), { count, cpa: count > 0 && cost != null ? cost / count : null }];
  }))]));
  return { cost, models, rows: mine.length };
}

// Только точная ссылка на одну книгу, без догадок по названию кампании.
export function landingId(url) {
  try {
    const u = new URL(String(url || ''));
    if (!['https:', 'http:'].includes(u.protocol) || !['litnet.com', 'www.litnet.com'].includes(u.hostname)) return null;
    return /^\/(?:ru|en)\/(?:book|reader)\/[^/]+-b(\d+)\/?$/i.exec(u.pathname)?.[1] || null;
  } catch { return null; }
}
export function campaignLanding(camp, ads = []) {
  const urls = ads.filter((a) => String(a.cid) === String(camp.id) && a.href).map((a) => a.href);
  const ids = urls.map(landingId);
  return ids.length && ids.every((id) => id && id === ids[0]) ? ids[0] : null;
}
export function sameLandingCampaigns(bookId, campaigns = [], ads = []) {
  if (!bookId) return [];
  return campaigns.filter((camp) => camp.state !== 'ARCHIVED' && campaignLanding(camp, ads) === String(bookId));
}
export function campaignTags(camp, ads = []) {
  const tags = [];
  const track = new URLSearchParams(String(camp.track || '').replace(/^\?/, ''));
  if (track.get('utm_litref')) tags.push(track.get('utm_litref'));
  for (const a of ads.filter((x) => String(x.cid) === String(camp.id))) {
    try { const tag = new URL(a.href).searchParams.get('utm_litref'); if (tag) tags.push(tag); } catch { /* нет ссылки */ }
  }
  return [...new Set(tags)];
}
export function repeatedTags(campaigns = [], ads = []) {
  const owners = new Map();
  for (const camp of campaigns) for (const tag of campaignTags(camp, ads)) {
    if (!owners.has(tag)) owners.set(tag, new Set());
    owners.get(tag).add(String(camp.id));
  }
  return [...owners].filter(([, ids]) => ids.size > 1).map(([tag]) => tag);
}
