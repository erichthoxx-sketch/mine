// Хранилище админки: Firebase (вход той же почтой, что в «Доходах» и «Мастерской») или пробный режим на localhost.
import { episodeStore, localEpisodes } from './episode-control.js';
import { firebaseConfig } from '../../js/firebase-config.js';
import { LOCAL, LS, loadLocal } from '../data.js';
import { openHouseStore } from '../house-notes.js';
import { openChapterQueue } from './chapter-queue.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

// ---------- пробный режим: всё в этом браузере ----------
const local = {
  local: true, episodes:localEpisodes(),
  onUser(cb) { cb({ email: 'пробный режим' }); },
  async load() { const d = loadLocal(); return { content: d.content, imgs: d.imgs || {}, owner: 'me' }; },
  _put(fn) { const d = loadLocal(); fn(d); d.imgs ||= {}; localStorage.setItem(LS, JSON.stringify(d)); },
  async saveContent(c) { this._put((d) => { d.content = c; }); },
  async putImg(id, data) { this._put((d) => { d.imgs = { ...d.imgs, [id]: data }; }); },
  async delImg(id) { this._put((d) => { delete d.imgs?.[id]; }); },
  async signOut() {},
  async listSubs() { return JSON.parse(localStorage.getItem('lanaSite.subs') || '[]').map((x, i) => ({ id: 'l' + i, ...x })); },
  async delSub(id) { const l = JSON.parse(localStorage.getItem('lanaSite.subs') || '[]'); l.splice(Number(id.slice(1)), 1); localStorage.setItem('lanaSite.subs', JSON.stringify(l)); },
  async listRaffle() { return Object.values(JSON.parse(localStorage.getItem('lanaSite.raffle') || '{}')); },
  async listWins() { return JSON.parse(localStorage.getItem('lanaSite.wins') || '[]').sort((a, b) => String(b.at).localeCompare(String(a.at))); },
  async award(w) {
    const wins = await this.listWins(), codes = await this.getCodes();
    if (wins.some((x) => x.week === w.week || x.code === w.code) || codes[w.book]?.[0] !== w.code) throw Error('changed');
    codes[w.book].shift();
    localStorage.setItem('lanaSite.codes', JSON.stringify(codes));
    localStorage.setItem('lanaSite.wins', JSON.stringify([...wins, w]));
    return codes[w.book];
  },
  async getCodes() { return JSON.parse(localStorage.getItem('lanaSite.codes') || '{}'); },
  async setCodes(book, list) { const all = JSON.parse(localStorage.getItem('lanaSite.codes') || '{}'); all[book] = list; localStorage.setItem('lanaSite.codes', JSON.stringify(all)); },
};

// ---------- Firebase ----------
async function firebase() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const ref = (c, id) => F.doc(db, c, id);
  return {
    local: false, episodes:episodeStore(db,F,auth),
    house: openHouseStore(db,F), chapters:openChapterQueue(db,F),
    onUser(cb) { A.onAuthStateChanged(auth, cb); },
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    reset: (email) => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth),
    // owner: 'me' — это она; 'other' — сайт закреплён за другим входом; при запрете правил — ошибка permission-denied
    async load({ readOnly = false } = {}) {
      const uid = auth.currentUser.uid;
      const own = await F.getDoc(ref('site', 'owner'));
      if (readOnly && !own.exists()) return { owner:'other' };
      if (!own.exists()) await F.setDoc(ref('site', 'owner'), { uid, at: new Date().toISOString() });
      else if (own.data().uid !== uid) return { owner: 'other' };
      const main = await F.getDoc(ref('site', 'main'));
      const content = main.exists() ? JSON.parse(main.data().json || 'null') : null;
      const imgs = {};
      (await F.getDocs(F.collection(db, 'site_img'))).forEach((d) => { imgs[d.id] = d.data().data || ''; });
      return { content, imgs, owner: 'me' };
    },
    saveContent: (c) => F.setDoc(ref('site', 'main'), { json: JSON.stringify(c), at: new Date().toISOString() }),
    putImg: (id, data) => F.setDoc(ref('site_img', id), { data }),
    delImg: (id) => F.deleteDoc(ref('site_img', id)),
    // подписчики: при старых правилах Firebase — ошибка permission-denied (админка попросит обновить правила)
    async listSubs() {
      const out = [];
      (await F.getDocs(F.collection(db, 'site_subs'))).forEach((d) => out.push({ id: d.id, ...d.data() }));
      return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    },
    delSub: (id) => F.deleteDoc(ref('site_subs', id)),
    // розыгрыш: кто какую книгу хочет, победы, промокоды (промокоды видит только владелица)
    async listRaffle() { const out = []; (await F.getDocs(F.collection(db, 'site_raffle'))).forEach((d) => out.push(d.data())); return out; },
    async listWins() { const out = []; (await F.getDocs(F.collection(db, 'site_wins'))).forEach((d) => out.push(d.data())); return out.sort((a, b) => String(b.at).localeCompare(String(a.at))); },
    // Один документ на неделю. Два окна не могут выдать один и тот же подарок.
    award: (w) => F.runTransaction(db, async (tx) => {
      const win = ref('site_wins', w.week), pool = ref('site_codes', w.book);
      const prior = await tx.get(win), stock = await tx.get(pool);
      const codes = stock.data()?.codes || [];
      if (prior.exists() || codes[0] !== w.code) throw Error('changed');
      const rest = codes.slice(1);
      tx.set(win, w);
      tx.set(pool, { codes:rest, at:w.at });
      return rest;
    }),
    async getCodes() { const out = {}; (await F.getDocs(F.collection(db, 'site_codes'))).forEach((d) => { out[d.id] = d.data().codes || []; }); return out; },
    setCodes: (book, list, expected) => F.runTransaction(db, async (tx) => {
      const pool = ref('site_codes', book), stock = await tx.get(pool);
      if (JSON.stringify(stock.data()?.codes || []) !== JSON.stringify(expected)) throw Error('changed');
      tx.set(pool, { codes:list, at:new Date().toISOString() });
    }),
  };
}

export const openStore = () => (LOCAL ? Promise.resolve(local) : firebase());

export function authError(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'Почта или пароль не подходят. Это та же почта, что в «Доходах».';
  if (/too-many-requests/.test(c)) return 'Слишком много попыток. Подождите пару минут.';
  if (/network/.test(c)) return 'Нет интернета — попробуйте ещё раз.';
  return 'Не получилось войти. Попробуйте ещё раз.';
}
