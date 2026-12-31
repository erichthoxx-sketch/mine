// Автосинхронизация ТОЛЬКО аналитических снимков с личным read-only MCP.
// Работает, когда открыто хотя бы одно приложение и владелица уже явно передала контекст.
// Рукописи, ключи и настройки сюда не попадают; никаких скрытых фоновых задач.
import { marketingSnapshot, incomeSnapshot, directSnapshot } from '../writer/js/ai-system.js';
import { financialLedger } from './sales-integrity.js';
import { saleId } from './calc.js';

// Сохраняем прежний формат предварительного просмотра. Учитываем ровно те
// продажи, которые попали в расчёт приложения. Суммы и исходные строки не правим.
const channels = new Map(['Литнет', 'Литгород', 'Литмаркет', 'Литрес', 'Автор.Тудей', 'Букривер']
  .map(name => [name.toLowerCase(), name]));
const normalize = s => String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
export function incomeForSync(data, at) {
  const raw = data.sales;
  if (!Array.isArray(raw) || !raw.length || raw.some(r => !r || typeof r !== 'object')) return null;
  const ledger = financialLedger(raw);
  if (ledger.warnings.length || ledger.sales.length >= 5000) return null;
  const ordered = [...ledger.sales].sort((a, b) => b.date.localeCompare(a.date));
  const out = incomeSnapshot({ ...data, sales: ordered }, at);
  if (out.sales.length !== ordered.length) return null;
  const seen = new Map(), groups = new Map();
  for (let i = 0; i < ordered.length; i++) {
    const r = ordered[i], row = out.sales[i];
    if (!r.id || typeof r.book !== 'string' || !r.book.trim() || r.qty < 1 || r.royalty < 0 ||
        r.refund || r.returned || (r.currency != null && r.currency !== 'RUB') ||
        !['date', 'book', 'bookId', 'kind', 'price', 'qty', 'royalty'].every(k => (row[k] ?? null) === (r[k] ?? null))) return null;
    // У старых импортов Литнета нет подписи площадки. Проверяем ключ импорта.
    // Произвольные подписи из ручного ввода за пределы приложения не передаём.
    const channel = normalize(r.platform);
    const label = channels.get(channel) || (!channel && !r.manual && r.id === saleId(r) ? 'Литнет' : '');
    if (label) row.platform = label;
    const group = JSON.stringify([r.date, normalize(r.book), label, r.kind]);
    const key = JSON.stringify([r.date, normalize(r.book), r.kind, Math.round(r.price * 100)]);
    const labels = seen.get(key) || new Set();
    // Совпадающие строки разделяем только при двух известных разных площадках.
    if (labels.size && (!label || labels.has('') || labels.has(label))) return null;
    if (groups.has(group) && groups.get(group) !== !!r.manual) return null;
    labels.add(label);
    seen.set(key, labels);
    groups.set(group, !!r.manual);
  }
  return out;
}

export function directForSync(docs, at, goals) {
  const snapshot = directSnapshot(docs, at, goals);
  const { stats = {}, mk = {} } = docs;
  return { ...snapshot, spendAt: stats.at || null, spendFrom: stats.spendFrom,
    spendTo: stats.spendTo, spendBasis: 'incl-vat', metrikaAt: mk.at || null,
    completeDaily: Array.isArray(stats.daily) && stats.daily.length <= 4000 };
}

const DELAY = 12000;
const MIN_GAP = 5 * 60000;
const RETRY = 5 * 60000;
const fnv = (value) => {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16) + ':' + value.length;
};
const getMark = (key) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};
const setMark = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* cookies/storage disabled */ }
};
const validWorker = (raw) => {
  try { const u = new URL(String(raw || '').trim()); return u.protocol === 'https:' && !u.username && !u.password ? u.origin : ''; }
  catch { return ''; }
};

// Закреплён адрес существующего сервиса. Сам адрес берём только из настроек.
// Хэш служит для проверки совпадения, авторизацию владелицы выполняет сервер.
const approvedOrigin = async (origin) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(origin));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') ===
    'b16fd6933b04c76149a30dae5eff97baf5f2773f0a7759471db7d88409158d3b';
};

export function startAiAutoSync(store, sections = ['income']) {
  const wanted = new Set(sections);
  let timer = null, busy = false;
  async function run() {
    if (busy || !navigator.onLine || store.mode !== 'firebase' || !store.user?.uid || !store.auth?.currentUser) return;
    const s = store.data.settings || {}, base = validWorker(s.bookAiWorker);
    if (!base || !s.aiConsentAt || !s.aiLastSyncedAt) return; // «Отключить всё» прекращает передачу
    const user = store.auth.currentUser, uid = store.user.uid, consent = s.aiConsentAt;
    const allowed = () => store.settingsServerLoaded === true && store.sync !== 'error' &&
      store.mode === 'firebase' && store.user?.uid === uid && user.uid === uid &&
      store.auth?.currentUser === user && store.data.settings?.aiConsentAt === consent &&
      !!store.data.settings?.aiLastSyncedAt && validWorker(store.data.settings?.bookAiWorker) === base;
    if (!allowed() || !await approvedOrigin(base) || !allowed()) return;
    const cases = [];
    const complete = (...names) => names.every((name) => !store.pending?.[name] && store.loaded?.[name] && Array.isArray(store.data[name]));
    if (wanted.has('marketing') && complete('w_books', 'w_ideas', 'w_contests', 'w_reviews', 'w_promolinks', 'w_blog')) {
      cases.push(['marketing', marketingSnapshot(store.data, '')]);
    }
    if (wanted.has('income') && complete('sales', 'books', 'campaigns', 'reports')) {
      try {
        const snapshot = incomeForSync(store.data, '');
        if (snapshot) cases.push(['income', snapshot]);
        else console.warn('Снимок доходов требует сверки');
      } catch { console.warn('Снимок доходов не сформирован'); }
    }
    if (wanted.has('direct') && complete('d_snap')) {
      const docs = Object.fromEntries(store.data.d_snap.map((x) => [x.id, x]));
      if (docs.main || docs.stats) cases.push(['direct', directForSync(docs, '', s.direct?.metrika?.goals)]);
    }
    if (!cases.length) return;
    busy = true;
    try {
      for (const [section, snapshot] of cases) {
        if (!navigator.onLine || !allowed()) break;
        const key = 'ai.sections:' + store.user.uid + ':' + section;
        const contentKey = fnv(JSON.stringify(snapshot));
        const last = getMark(key);
        const elapsed = Date.now() - (last?.at || 0);
        if (last?.hash === contentKey && elapsed < 12 * 3600000) continue;
        if (last && elapsed < MIN_GAP) { schedule(MIN_GAP - elapsed + 1000); continue; }
        try {
          // Время указывается при отправке, поэтому контроль изменений не зависит от timestamp.
          snapshot.generatedAt = new Date().toISOString();
          const token = await user.getIdToken();
          if (!allowed() || !navigator.onLine) break;
          const res = await fetch(base + '/sync/section/' + section, {
            method: 'PUT', redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify(snapshot)
          });
          const answer = await res.json().catch(() => ({}));
          if (!res.ok || answer.ok !== true) throw Error(answer.error || 'HTTP ' + res.status);
          setMark(key, { hash: contentKey, at: Date.now() });
        } catch (e) {
          console.warn('Обновление не подтверждено');
          schedule(RETRY);
        }
      }
    } finally { busy = false; }
  }
  function schedule(ms = DELAY) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; run().catch(() => console.warn('Обновление приостановлено')); }, ms);
  }
  store.subscribe(() => schedule());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(2000);
  });
  // На случай истёкшего токена/временной ошибки — только пока приложение открыто.
  const retryInterval = setInterval(() => {
    if (document.visibilityState === 'visible') schedule();
  }, 15 * 60000);
  return () => { clearTimeout(timer); clearInterval(retryInterval); };
}
