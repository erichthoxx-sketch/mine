// Хранилище данных. Два режима с одинаковым интерфейсом:
//  • firebase — вход по почте, данные в Firestore, синхронизация между телефоном и компьютером;
//  • local — пробный режим: данные в этом браузере (если Firebase ещё не настроен).
import { COLLECTIONS } from './parse.js';
import { firebaseConfig } from './firebase-config.js';

export const DEFAULT_SETTINGS = {
  pseudonym: 'Лана Фрейтаг',
  taxRate: 4,            // % — самозанятая (НПД): 4 % с доходов от физлиц
  taxBase: 'gross',      // gross — от полной цены книг; royalty — от роялти
  litnetThreshold: 10000,
  litnetPct: 20,
  baseDays: 14,
  rocketCap: 50,
  widgetStep: 20000,     // приоритетные показы в виджетах: за каждые 20 000 ₽ рекламы в месяц…
  widgetPerRub: 2,       // …по 2 показа за каждый рубль — начисляются в следующем месяце
  goalStart: '2026-10',
  goalAmount: 50000,
  goalGrowth: 12,        // % в месяц
  planOverrides: {},
};

const clean = (o) => JSON.parse(JSON.stringify(o));
const emptyData = (colls) => Object.fromEntries([['settings', { ...DEFAULT_SETTINGS }], ...colls.map((c) => [c, []])]);

// На localhost (проверка при разработке) всегда пробный режим
const isLocalDev = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const firebaseConfigured = !isLocalDev && !Object.values(firebaseConfig).some((v) => String(v).includes('ВСТАВЬТЕ'));

class Base {
  constructor(colls = COLLECTIONS) { this.colls = colls; this.data = emptyData(colls); this.listeners = new Set(); this.user = null; this.mode = 'local'; this.sync = 'ok'; }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.version = (this.version || 0) + 1; this.listeners.forEach((f) => f(this.data)); }
  // куски по 400 (предел одной записи Firestore) уходят одновременно, а не по очереди — большая выгрузка сохраняется быстрее
  async putMany(coll, items) { const parts = []; for (let i = 0; i < items.length; i += 400) parts.push(items.slice(i, i + 400)); await Promise.all(parts.map((p) => this._write(coll, p, []))); }
  async removeMany(coll, ids) { for (let i = 0; i < ids.length; i += 400) await this._write(coll, [], ids.slice(i, i + 400)); }
  put(coll, item) { return this.putMany(coll, [item]); }
  // Обновляет только указанные поля, чтобы фоновая синхронизация
  // не могла стереть изменения другой формы или вкладки.
  async patch(coll, id, fields) {
    const previous = this.data[coll]?.find(item => String(item.id) === String(id));
    if (!previous) throw new Error('Запись не найдена — изменения не сохранены');
    return this.put(coll, { ...previous, ...clean(fields), id: previous.id });
  }
  // Private piracy journal: append an exact event without changing any workflow or evidence fields.
  async appendPiracyHistory(id, entry) {
    const item = this.data.w_piracy?.find(x => String(x.id) === String(id));
    if (!item) throw new Error('Находка не найдена');
    const old = Array.isArray(item.contactHistory) ? item.contactHistory : [];
    if (old.some(x => JSON.stringify(x) === JSON.stringify(entry))) return;
    await this.patch('w_piracy', id, { contactHistory: [...old, clean(entry)] });
  }
  remove(coll, id) { return this.removeMany(coll, [id]); }
  async replaceAll(backup) {
    await this.saveSettings({ ...(backup.settings || {}) });
    for (const c of this.colls) {
      if (!backup[c]) continue;
      const keep = new Set(backup[c].map((x) => String(x.id)));
      await this.removeMany(c, this.data[c].filter((x) => !keep.has(String(x.id))).map((x) => x.id));
      await this.putMany(c, backup[c]);
    }
  }
}

// ---------- пробный режим ----------
class LocalStore extends Base {
  constructor(colls, key = 'authorTracker.v1') { super(colls); this.mode = 'local'; this.key = key; }
  async init() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (raw) this.data = { ...emptyData(this.colls), ...raw, settings: { ...DEFAULT_SETTINGS, ...raw.settings } };
    } catch { /* пустое хранилище */ }
    this.user = { email: 'пробный режим' };
    this.settingsLoaded = true;
    this.loaded = Object.fromEntries(this.colls.map((c) => [c, true]));
    this.emit();
  }
  _save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch { this.sync = 'error'; } this.emit(); }
  async _write(coll, items, delIds) {
    const arr = this.data[coll];
    const idx = new Map(arr.map((x, i) => [String(x.id), i]));
    for (const it of items) {
      const c = clean(it);
      if (idx.has(String(c.id))) arr[idx.get(String(c.id))] = c; else { idx.set(String(c.id), arr.length); arr.push(c); }
    }
    if (delIds.length) { const d = new Set(delIds.map(String)); this.data[coll] = arr.filter((x) => !d.has(String(x.id))); }
    this._save();
  }
  async saveSettings(s) { this.data.settings = { ...this.data.settings, ...clean(s) }; this._save(); }
  async signOut() { /* в пробном режиме выходить некуда */ }
}

// ---------- Firebase ----------
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
class FirebaseStore extends Base {
  constructor(colls) { super(colls); this.mode = 'firebase'; this.authReady = false; this.unsubs = []; }
  async init() {
    const [{ initializeApp }, A, F] = await Promise.all([
      import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js'),
    ]);
    this.A = A; this.F = F;
    const app = initializeApp(firebaseConfig);
    this.auth = A.getAuth(app);
    this.db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    await new Promise((resolve) => {
      A.onAuthStateChanged(this.auth, (u) => {
        const nextUid = u?.uid || null;
        // Смена аккаунта: не показываем/не используем прошлую кешированную базу.
        if ((this.user?.uid || null) !== nextUid) {
          this.data = emptyData(this.colls);
          this.loaded = {};
          this.pending = {};
          this.settingsLoaded = false;
          this.settingsServerLoaded = false;
          this.sync = 'ok';
          this.error = null;
        }
        this.user = u ? { email: u.email, uid: u.uid } : null;
        this.unsubs.forEach((f) => f()); this.unsubs = [];
        if (u) this._listen(u.uid);
        this.authReady = true; this.emit(); resolve();
      });
    });
  }
  _listen(uid) {
    const { collection, doc, onSnapshot } = this.F;
    // Для источников расходов важна именно текущая версия, а не первый ответ сервера.
    const confirmed = new WeakSet();
    const remember = (rows, meta) => {
      if (meta?.fromCache === false && meta.hasPendingWrites === false) confirmed.add(rows);
    };
    this.serverRows = (...names) => this.user?.uid === uid && this.sync !== 'error' &&
      names.every(k => confirmed.has(this.data[k]) && !this.pending?.[k]);
    for (const c of this.colls) {
      this.unsubs.push(onSnapshot(collection(this.db, 'users', uid, c), { includeMetadataChanges: true }, (snap) => {
        this.data[c] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        remember(this.data[c], snap.metadata);
        if (!snap.metadata.fromCache) (this.loaded ||= {})[c] = true; // пришло с сервера — данные полные
        // «сохраняется…», пока хотя бы в одной коллекции есть неподтверждённые записи
        (this.pending ||= {})[c] = snap.metadata.hasPendingWrites;
        if (this.sync !== 'error') this.sync = Object.values(this.pending).some(Boolean) ? 'pending' : 'ok';
        this.emit();
      }, (e) => { this.sync = 'error'; this.error = e; this.emit(); }));
    }
    this.unsubs.push(onSnapshot(doc(this.db, 'users', uid, 'meta', 'settings'), { includeMetadataChanges: true }, (d) => {
      this.data.settings = { ...DEFAULT_SETTINGS, ...(d.exists() ? d.data() : {}) };
      if (d.exists()) remember(this.data.settings, d.metadata);
      this.settingsLoaded = !d.metadata?.fromCache || d.exists();
      if (!d.metadata?.fromCache) this.settingsServerLoaded = true;
      this.emit();
    }));
  }
  // CSV нельзя сопоставлять с неполным офлайн-кешем.
  // Считываем обе необходимые коллекции непосредственно с Firestore при импорте,
  // не требуя прихода metadata-only onSnapshot-событий от других разделов.
  async prepareSalesImport() {
    if (!this.user) throw new Error('Нужно войти в аккаунт');
    const { collection, getDocsFromServer } = this.F;
    const uid = this.user.uid;
    const names = ['sales', 'books'];
    // Каждый запрос ограничен по времени, включая повторные. Не используем
    // ранее загруженный кеш как доказательство актуальности базы.
    const confirmed = s => s?.metadata?.fromCache === false && s.metadata.hasPendingWrites === false;
    const pending = () => this.pending?.sales || this.pending?.books;
    let snapshots, lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (uid !== this.user?.uid) throw new Error('Аккаунт изменился во время загрузки');
      if (pending()) throw new Error('Есть продажи или книги, которые еще сохраняются. Повтори импорт после сохранения.');
      let timer, done = false;
      const unsubs = [];
      const finish = () => {
        done = true;
        for (const unsubscribe of unsubs) try { unsubscribe(); } catch { /* уже отключена */ }
      };
      // Свежий запрос без использования ранее выставленных loaded-флагов.
      const direct = Promise.resolve().then(()=>Promise.all(names.map(name => getDocsFromServer(collection(this.db, 'users', uid, name))))).then(result=>{
        if (!result.every(confirmed)) throw new Error('Firebase вернул неподтвержденные данные');
        return result;
      });
      const candidates = [direct];
      // Если прямой запрос не ответил, слушаем новые события именно по продажам и книгам.
      // Принимаем только полные серверные снимки без незаписанных изменений (в том числе metadata-only).
      // Старый кеш и прежние события загрузки не являются доказательством.
      if (attempt > 0 && typeof this.F.onSnapshot === 'function') {
        candidates.push(new Promise((resolve,reject)=>{
          const current = new Map();
          for (const name of names) {
            if (done) break;
            const unsubscribe = this.F.onSnapshot(collection(this.db,'users',uid,name),
              {includeMetadataChanges:true}, snapshot=>{
                if(done)return;
                if(uid!==this.user?.uid){reject(new Error('Аккаунт изменился во время загрузки'));return;}
                if(confirmed(snapshot))current.set(name,snapshot);else current.delete(name);
                if(current.size===names.length&&!pending())resolve(names.map(n=>current.get(n)));
              }, reject);
            if(done)unsubscribe();else unsubs.push(unsubscribe);
          }
        }));
      }
      try {
        snapshots = await Promise.race([
          Promise.any(candidates).catch(error=>{throw error.errors?.[0] || error;}),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Firebase не ответил за 8 секунд')), 8000);
          }),
        ]);
        if (!snapshots.every(confirmed)) throw new Error('Firebase вернул неподтвержденные данные');
        break;
      } catch (e) {
        snapshots = null;
        lastError = e;
      } finally { clearTimeout(timer); finish(); }
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (uid !== this.user?.uid) throw new Error('Аккаунт изменился во время загрузки');
    if (!snapshots)
      throw new Error('Не удалось сверить продажи и книги с Firebase. Данные не изменены. Повтори импорт после восстановления связи. (' + (lastError?.message || 'нет ответа сервера') + ')');
    // Не затираем локальные неподтвержденные изменения серверной копией.
    if (this.pending?.sales || this.pending?.books)
      throw new Error('Есть продажи или книги, которые еще сохраняются. Повтори импорт после сохранения.');
    for (let i = 0; i < names.length; i++) {
      this.data[names[i]] = snapshots[i].docs.map(d => ({ ...d.data(), id: d.id }));
      (this.loaded ||= {})[names[i]] = true;
    }
    this.emit();
  }
  async _write(coll, items, delIds) {
    const { writeBatch, doc } = this.F;
    const b = writeBatch(this.db);
    for (const it of items) { const c = clean(it); b.set(doc(this.db, 'users', this.user.uid, coll, String(c.id)), c); }
    for (const id of delIds) b.delete(doc(this.db, 'users', this.user.uid, coll, String(id)));
    // Без сети запись ставится в очередь и уйдёт при появлении связи, поэтому не ждём подтверждения сервера
    const p = b.commit();
    p.catch((e) => { this.sync = 'error'; this.error = e; this.emit(); });
    if (navigator.onLine) await p;
  }
  async patch(coll, id, fields) {
    if (!this.user) throw new Error('Нужно войти в аккаунт');
    const { updateDoc, doc } = this.F;
    // Firestore обновит поля атомарно, без подмены остальных полей документа.
    const update = { ...clean(fields) };
    delete update.id;
    const p = updateDoc(doc(this.db, 'users', this.user.uid, coll, String(id)), update);
    p.catch(e => { this.sync = 'error'; this.error = e; this.emit(); });
    if (navigator.onLine) await p;
  }
  async appendPiracyHistory(id, entry) {
    if (!this.user) throw new Error('Нужно войти в аккаунт');
    const { updateDoc, doc, arrayUnion } = this.F;
    // Firebase deduplicates identical objects and preserves entries added in other tabs.
    const p = updateDoc(doc(this.db, 'users', this.user.uid, 'w_piracy', String(id)), { contactHistory: arrayUnion(clean(entry)) });
    p.catch(e => { this.sync = 'error'; this.error = e; this.emit(); });
    if (navigator.onLine) await p;
  }
  // Пишем только изменённые поля (каждое — целиком), а не весь документ: иначе приложение со старой копией настроек
  // (другая вкладка, телефон после сна, одновременная синхронизация Todoist) затирало свежие правки — дата домена «откатывалась»
  async saveSettings(s) {
    const { setDoc, updateDoc, doc } = this.F;
    const patch = clean(s);
    if (!Object.keys(patch).length) return;
    this.data.settings = { ...this.data.settings, ...patch };
    this.emit();
    const ref = doc(this.db, 'users', this.user.uid, 'meta', 'settings');
    try { await updateDoc(ref, patch); }
    catch (e) { if (e?.code === 'not-found') await setDoc(ref, { ...this.data.settings }); else throw e; }
  }
  signIn(email, pw) { return this.A.signInWithEmailAndPassword(this.auth, email, pw); }
  signUp(email, pw) { return this.A.createUserWithEmailAndPassword(this.auth, email, pw); }
  reset(email) { return this.A.sendPasswordResetEmail(this.auth, email); }
  signOut() { return this.A.signOut(this.auth); }
}

// colls — какие коллекции нужны приложению; localKey — где хранить пробный режим
export function createStore({ colls = COLLECTIONS, localKey } = {}) { return firebaseConfigured ? new FirebaseStore(colls) : new LocalStore(colls, localKey); }

export function authErrorText(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found/.test(c)) return 'Неверная почта или пароль.';
  if (/email-already-in-use/.test(c)) return 'Этот адрес уже зарегистрирован — нажмите «Войти».';
  if (/weak-password/.test(c)) return 'Пароль слишком простой: нужно минимум 6 символов.';
  if (/invalid-email/.test(c)) return 'Проверьте адрес почты.';
  if (/network/.test(c)) return 'Нет связи с интернетом.';
  if (/too-many/.test(c)) return 'Слишком много попыток. Подождите несколько минут.';
  return 'Не получилось: ' + (e?.message || c);
}
