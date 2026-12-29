// Shared by the live site's editor and the Workshop. Mutable manuscripts are never written to site/main.
const PRIVATE = 'site_house_notes', PUBLIC = 'site_house_public_notes';
const OWNER = 'site_house_owner', SETTINGS = 'site_house_settings';
const blank = () => ({ visible:false, announcement:'', updatedAt:null });
const closed = () => ({ visible:false, announcement:'', notes:[] });
const iso = (v) => v?.toDate ? v.toDate().toISOString() : (v || null);
const idOf = (v) => {
  const id = String(v || '');
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw Error('invalid-id');
  return id;
};
export function validHouseNote(input, now = Date.now()) {
  const title = String(input.title || '').trim(), text = String(input.text || '');
  const status = input.status || 'draft';
  if (title.length > 160 || text.length > 60000) throw Error('too-long');
  if (!['draft','scheduled','published'].includes(status)) throw Error('invalid-status');
  let publishAt = null;
  if (status !== 'draft') {
    if (!title || !text.trim()) throw Error('empty-note');
    const when = input.publishAt == null && status === 'published' ? now : Date.parse(input.publishAt);
    // Editing a previously scheduled note after it goes live should be an explicit publish/unpublish operation.
    if (!Number.isFinite(when) || (status === 'scheduled' ? when <= now : when > now)) throw Error('invalid-date');
    publishAt = new Date(when).toISOString();
  }
  return { title, text, status, publishAt };
}
const readNote = (snapshot) => {
  const n = snapshot.data();
  return { id:snapshot.id, title:n.title || '', text:n.text || '', status:n.status || 'draft',
    publishAt:iso(n.publishAt), updatedAt:iso(n.updatedAt) };
};
const readSettings = (snapshot) => {
  const x = snapshot.data();
  return x ? { visible:x.visible===true, announcement:x.announcement || '', updatedAt:iso(x.updatedAt) } : blank();
};
const checkVersion = (snapshot, expected) => {
  if (expected !== undefined && (expected || null) !== iso(snapshot.data()?.updatedAt)) throw Error('conflict');
};
const sortNotes = (docs) => docs.map(readNote).sort((a,b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

export function openHouseStore(db, F) {
  const notes = F.collection(db, PRIVATE);
  const owner = F.doc(db, OWNER, 'main'), publicSettings = F.doc(db, SETTINGS, 'main');
  const pub = (id) => F.doc(db, PUBLIC, id);
  return {
    async listNotes() { return sortNotes((await F.getDocsFromServer(notes)).docs); },
    watchNotes(next, error) { return F.onSnapshot(notes, s => next(sortNotes(s.docs)), error); },
    async saveNote(input, { expectedUpdatedAt } = {}) {
      const n = validHouseNote(input);
      const ref = input.id ? F.doc(notes, idOf(input.id)) : F.doc(notes);
      await F.runTransaction(db, async t => {
        const old = await t.get(ref);
        if (input.id) checkVersion(old, expectedUpdatedAt);
        const at = n.publishAt ? F.Timestamp.fromDate(new Date(n.publishAt)) : null;
        t.set(ref, { ...n, publishAt:at, updatedAt:F.serverTimestamp() });
        if (at) t.set(pub(ref.id), { title:n.title, text:n.text, publishAt:at });
        else t.delete(pub(ref.id));
      });
      return readNote(await F.getDocFromServer(ref));
    },
    async deleteNote(id, { expectedUpdatedAt } = {}) {
      const ref = F.doc(notes, idOf(id));
      await F.runTransaction(db, async t => {
        checkVersion(await t.get(ref), expectedUpdatedAt);
        t.delete(ref); t.delete(pub(ref.id));
      });
    },
    async getSettings() { return readSettings(await F.getDocFromServer(owner)); },
    async saveSettings(input, { expectedUpdatedAt } = {}) {
      const announcement = String(input.announcement || '').trim();
      if (announcement.length > 3000) throw Error('too-long');
      const visible = input.visible === true;
      await F.runTransaction(db, async t => {
        checkVersion(await t.get(owner), expectedUpdatedAt);
        t.set(owner, { visible, announcement, updatedAt:F.serverTimestamp() });
        t.set(publicSettings, { visible, announcement:visible ? announcement : '' });
        // Скрытый Дом не должен автоматически открыть игру при следующем запуске.
        if (!visible) t.delete(F.doc(db,'site','episode01'));
      });
      return readSettings(await F.getDocFromServer(owner));
    },
  };
}
const noStore = { cache:'no-store', credentials:'omit' };
const timeout = () => typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(6500) : undefined;
const suffix = (key) => '?key=' + encodeURIComponent(key);
export async function loadHousePublic(base, apiKey, fetcher = fetch) {
  try {
    const r = await fetcher(base + '/site_house_settings/main' + suffix(apiKey), { ...noStore, signal:timeout() });
    if (!r.ok) return closed();
    const config = (await r.json()).fields;
    if (config?.visible?.booleanValue !== true) return closed();
    // Use a timestamp at/before Firestore's own HTTP time when the header is readable.
    // Firestore rules independently prevent early publication even on misconfigured clocks.
    const date = Date.parse(r.headers?.get('date'));
    const cut = new Date(Math.min(Date.now(), Number.isFinite(date) ? date : Date.now()) - 1000).toISOString();
    const query = { structuredQuery:{
      from:[{collectionId:PUBLIC}],
      where:{fieldFilter:{field:{fieldPath:'publishAt'},op:'LESS_THAN_OR_EQUAL',value:{timestampValue:cut}}},
      orderBy:[{field:{fieldPath:'publishAt'},direction:'DESCENDING'}], limit:100,
    } };
    const rr = await fetcher(base + ':runQuery' + suffix(apiKey), { ...noStore, signal:timeout(), method:'POST',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify(query) });
    if (!rr.ok) return closed();
    const rows = await rr.json();
    if (!Array.isArray(rows)) return closed();
    const due = rows.flatMap(row => {
      const n = row.document?.fields;
      const at = n?.publishAt?.timestampValue;
      return at && Number.isFinite(Date.parse(at)) && Date.parse(at) <= Date.now()
        ? [{ id:row.document.name.split('/').pop(), title:n.title?.stringValue || '', text:n.text?.stringValue || '', publishAt:at }]
        : [];
    });
    return { visible:true, announcement:config.announcement?.stringValue || '', notes:due };
  } catch { return closed(); }
}
