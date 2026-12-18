// Google Диск и Google Документы. Вход Google — отдельно от входа в приложение, токен живёт ~1 час,
// дальше Google просит подтвердить одним нажатием. На localhost — пробный «диск» для проверки интерфейса.
import { googleClientId } from '../../js/firebase-config.js';
import { charsFromDocsJson, charsFromDocxXml, gainOf } from './wcalc.js';
import { assertReadableDoc } from './chapter-sync.js';

const SCOPE = 'https://www.googleapis.com/auth/drive';
export const MIME = {
  doc: 'application/vnd.google-apps.document',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  folder: 'application/vnd.google-apps.folder',
};
const isLocalDev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const driveConfigured = isLocalDev || !String(googleClientId).includes('ВСТАВЬТЕ');
export class NeedAuth extends Error {}

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* нет доступа к памяти браузера */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ок */ } },
};

let token = null;
function loadToken() {
  try { const t = JSON.parse(ls.get('gdrive.token') || 'null'); token = t && t.exp > Date.now() ? t : null; } catch { token = null; }
  return token;
}
// «Подключён» — если доступ к Диску уже давали на этом устройстве. Сам ключ Google живёт ~1 час;
// когда он истёк, следующее нажатие любой кнопки Диска тихо берёт новый (без экрана согласия).
export const isConnected = () => (isLocalDev ? !!ls.get('gdrive.mock') : !!loadToken() || !!ls.get('gdrive.consented'));
export const hasFreshToken = () => (isLocalDev ? !!ls.get('gdrive.mock') : !!loadToken());
// доступ скоро кончится (меньше 10 минут) или уже кончился — пора взять новый по ближайшему нажатию
export const tokenSoon = () => (isLocalDev ? false : !loadToken() || token.exp - Date.now() < 10 * 60e3);

let gis;
export function preload() {
  if (isLocalDev || !driveConfigured) return Promise.resolve();
  return (gis ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    const fail = () => {
      clearTimeout(timer);
      s.remove();
      gis = null;
      rej(new Error('Не загрузился вход Google. Проверьте интернет и попробуйте ещё раз.'));
    };
    const timer = setTimeout(fail, 12000);
    s.onload = () => { clearTimeout(timer); res(); };
    s.onerror = fail;
    document.head.appendChild(s);
  }));
}

// Свежий ключ Google: если есть — сразу; если истёк — короткое окно Google без вопросов (уже разрешено).
// Вызывать в начале обработчика нажатия, до других ожиданий, — иначе браузер заблокирует окно.
export async function ensureToken() {
  if (isLocalDev || loadToken()) return;
  await connect();
}

// Вызывать только по нажатию кнопки — иначе браузер заблокирует окно Google
export async function connect() {
  if (isLocalDev) { ls.set('gdrive.mock', '1'); return; }
  if (!window.google?.accounts?.oauth2) await preload();
  await new Promise((res, rej) => {
    let finished = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) rej(error); else res();
    };
    const timer = setTimeout(() => finish(new Error('Google не завершил вход. Закройте окно входа и попробуйте ещё раз.')), 60000);
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: googleClientId,
        scope: SCOPE,
        callback: (r) => {
          if (finished) return;
          if (r.error) { finish(new Error(r.error_description || r.error)); return; }
          token = { access_token: r.access_token, exp: Date.now() + (Number(r.expires_in) - 60) * 1000 };
          ls.set('gdrive.token', JSON.stringify(token)); ls.set('gdrive.consented', '1');
          // запоминаем почту Google — в следующий раз окно не спрашивает, какой аккаунт
          if (!ls.get('gdrive.email')) fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + r.access_token } }).then((x) => x.json()).then((j) => { if (j?.user?.emailAddress) ls.set('gdrive.email', j.user.emailAddress); }).catch(() => {});
          finish();
        },
        error_callback: (e) => finish(new Error(e?.type === 'popup_closed' ? 'Окно Google закрыто — нажмите ещё раз.' : (e?.message || 'Google не дал доступ'))),
      });
      const hint = ls.get('gdrive.email');
      client.requestAccessToken({ prompt: ls.get('gdrive.consented') ? '' : 'consent', ...(hint ? { login_hint: hint, hint } : {}) });
    } catch (e) { finish(e); }
  });
}
export function disconnect() {
  if (isLocalDev) { ls.del('gdrive.mock'); return; }
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token.access_token, () => {});
  token = null; ls.del('gdrive.token'); ls.del('gdrive.consented'); ls.del('gdrive.email');
}

async function gfetch(url, opts = {}) {
  if (!loadToken()) throw new NeedAuth(ls.get('gdrive.consented') ? 'Google просит обновить доступ — нажмите «Обновить» на Главной.' : 'Подключите Google Диск (кнопка вверху).');
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token.access_token } });
  if (r.status === 401) { token = null; ls.del('gdrive.token'); throw new NeedAuth('Google просит обновить доступ — нажмите «Обновить» на Главной.'); }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json())?.error?.message || ''; } catch { /* ок */ }
    throw new Error(`Google Диск: ${r.status}${msg ? ' — ' + msg : ''}`);
  }
  return r;
}
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const FIELDS = 'id,name,mimeType,createdTime,modifiedTime,webViewLink,parents,shortcutDetails(targetId,targetMimeType)';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const isDoc = (m) => m === MIME.doc || m === MIME.docx;
const q = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function listQuery(query, fields = FIELDS) {
  if (isLocalDev) return mock.query(query);
  const out = [];
  let page = '';
  do {
    const u = `${DRIVE}?q=${encodeURIComponent(query)}&fields=nextPageToken,files(${fields})&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? '&pageToken=' + page : ''}`;
    const j = await (await gfetch(u)).json();
    out.push(...j.files); page = j.nextPageToken || '';
  } while (page);
  return out;
}

export const findFolders = (name) => listQuery(`mimeType='${MIME.folder}' and name contains '${q(name)}' and trashed=false`);

// Все документы (Google Документы и Word) в папке и её подпапках, с путём
export async function listDocsTree(folderId, depth = 6) {
  const docs = [];
  let level = [{ id: folderId, path: '' }];
  for (let d = 0; d < depth && level.length; d++) {
    const next = [];
    for (const f of level) {
      for (const x of await listQuery(`'${f.id}' in parents and trashed=false`)) {
        // ярлыки (shortcut) ведут на настоящий файл или папку — идём по ним тоже
        const sc = x.mimeType === SHORTCUT ? x.shortcutDetails : null;
        const mime = sc ? sc.targetMimeType : x.mimeType, id = sc ? sc.targetId : x.id;
        if (mime === MIME.folder) next.push({ id, path: f.path ? `${f.path} / ${x.name}` : x.name });
        else if (isDoc(mime)) docs.push({ ...x, id, mimeType: mime, path: f.path });
      }
    }
    level = next;
  }
  return docs.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

// Поиск документов по названию по всему Диску (включая «Доступные мне»)
export async function searchDocs(name) {
  if (isLocalDev) return mock.search(name);
  const found = await listQuery(`name contains '${q(name)}' and (mimeType='${MIME.doc}' or mimeType='${MIME.docx}') and trashed=false`);
  return found.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export async function fileMeta(id) {
  if (isLocalDev) return mock.meta(id);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await (await gfetch(`${DRIVE}/${id}?fields=${FIELDS}&supportsAllDrives=true`, { signal: controller.signal })).json();
  } finally { clearTimeout(timer); }
}
// даты всех версий файла из истории Google (для справки об авторстве)
export async function revisionDates(id) {
  if (isLocalDev) return [];
  const out = []; let page = '';
  do {
    const j = await (await gfetch(`${DRIVE}/${id}/revisions?fields=nextPageToken,revisions(modifiedTime)&pageSize=1000${page ? `&pageToken=${page}` : ''}`)).json();
    out.push(...(j.revisions || []).map((r) => r.modifiedTime));
    page = j.nextPageToken || '';
  } while (page);
  return out;
}
// папка, в которой лежит файл (например, папка книги — там, где её Документ)
export async function parentOf(id) { return (await fileMeta(id))?.parents?.[0] || null; }
// перенести файл в папку (если он ещё не там)
export async function moveFile(id, toId) {
  const m = await fileMeta(id), from = m?.parents || [];
  if (!toId || from.includes(toId)) return m;
  if (isLocalDev) return mock.move(id, toId);
  return (await gfetch(`${DRIVE}/${id}?addParents=${toId}&removeParents=${from.join(',')}&fields=${FIELDS}&supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
}

let jszip;
// Библиотека лежит в самом приложении. Если сайт успел обновиться, пока страница была открыта, папки старой версии
// уже нет — тогда берём постоянную копию (vendor/ в корне сайта), а в крайнем случае — с cdnjs.
const JSZIP_SRC = [new URL('../../js/vendor/jszip.min.js', import.meta.url).href, new URL('../../../vendor/jszip.min.js', import.meta.url).href, 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'];
const addScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(); }; document.head.appendChild(s); });
export const loadJsZip = () => (jszip ||= (async () => {
  if (window.JSZip) return window.JSZip;
  for (const src of JSZIP_SRC) { try { await addScript(src); if (window.JSZip) return window.JSZip; } catch { /* следующий источник */ } }
  jszip = null;
  throw new Error('Не загрузился модуль для Word — обновите страницу');
})());

// Знаки в файле книги: {total, tabs}
export async function countFile(file) {
  if (isLocalDev) return mock.count(file);
  if (file.mimeType === MIME.doc) {
    const j = await getChapterDoc(file.id);
    return charsFromDocsJson(j);
  }
  const buf = await (await gfetch(`${DRIVE}/${file.id}?alt=media&supportsAllDrives=true`)).arrayBuffer();
  const Zip = await loadJsZip();
  const xml = await (await Zip.loadAsync(buf)).file('word/document.xml').async('string');
  return { total: charsFromDocxXml(xml), tabs: [] };
}

// Сколько знаков прибавилось в файле с начала каждого из дней dates (по истории версий Google Диска).
// Возвращает {дата: прирост | null}. Правок после полуночи этой даты не было — 0; узнать нельзя — null.
// Обе версии считаются одинаково (выгрузка текста), поэтому разница честная.
// count — как считать знаки в тексте версии (по умолчанию весь текст; для Документа с промтами — только рукопись)
// diag — для «как посчитано»: сколько версий, с какой версией сравнивали каждую дату и каким способом
export async function gainsSince(file, dates, count = countPlain, diag = {}, { timeout = 45000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try { return await readGains(file, dates, count, diag, controller.signal); }
  catch (e) { if (controller.signal.aborted) throw Error('История версий Google не ответила вовремя. Главы уже обновлены.'); throw e; }
  finally { clearTimeout(timer); }
}
async function readGains(file, dates, count, diag, signal) {
  const out = Object.fromEntries(dates.map((d) => [d, null]));
  if (isLocalDev) return out;
  const j = await (await gfetch(`${DRIVE}/${file.id}/revisions?fields=revisions(id,modifiedTime,exportLinks)&pageSize=1000`, { signal })).json();
  const revs = (j.revisions || []).sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
  diag.revs = revs.length; diag.first = revs[0]?.modifiedTime || ''; diag.at = {};
  if (!revs.length) return out;
  const last = revs[revs.length - 1];
  // «сейчас» — сам файл, а не последняя версия: Диск собирает версии с опозданием, и утренние правки
  // иначе теряются (было: последняя версия вчерашняя → «сегодня не писала» → +0)
  const nowRev = file.mimeType === MIME.doc ? { id: '__now', now: true } : last;
  const lastTime = file.modifiedTime && file.modifiedTime > last.modifiedTime ? file.modifiedTime : last.modifiedTime;
  const memo = new Map();
  const textOf = async (rev) => {
    if (memo.has(rev.id)) return memo.get(rev.id);
    let n;
    if (file.mimeType === MIME.doc) {
      const url = rev.now ? `${DRIVE}/${file.id}/export?mimeType=text/plain` : rev.exportLinks?.['text/plain'];
      if (!url) throw new Error('нет выгрузки версии');
      n = count(await (await gfetch(url, { signal })).text());
    } else {
      const buf = await (await gfetch(`${DRIVE}/${file.id}/revisions/${rev.id}?alt=media`, { signal })).arrayBuffer();
      const Zip = await loadJsZip();
      n = charsFromDocxXml(await (await Zip.loadAsync(buf)).file('word/document.xml').async('string'));
    }
    memo.set(rev.id, n);
    return n;
  };
  // нужные версии скачиваем сразу по 4 — так в разы быстрее, чем по одной
  const need = [nowRev, ...new Set(dates.map((d) => { const mid = new Date(d + 'T00:00:00').toISOString(); return lastTime < mid ? null : [...revs].reverse().find((r) => r.modifiedTime < mid); }).filter(Boolean))];
  for (let i = 0; i < need.length; i += 4) await Promise.all(need.slice(i, i + 4).map((r) => textOf(r)));
  for (const d of dates) {
    const midnight = new Date(d + 'T00:00:00').toISOString();
    if (lastTime < midnight) { out[d] = 0; continue; } // после этой даты файл не меняли
    const before = [...revs].reverse().find((r) => r.modifiedTime < midnight);
    if (!before) continue; // файл появился позже — честно не посчитать
    const now = await textOf(nowRev), was = await textOf(before), g = gainOf(now, was);
    out[d] = g.gain;
    const pick = (x) => (typeof x === 'number' ? x : g.mode === 'по вкладкам' ? x.titles : x.heads);
    diag.at[d] = { rev: before.modifiedTime, mode: g.mode, now: pick(now), was: pick(was) };
  }
  return out;
}
const countPlain = (t) => (t || '').replace(/^\uFEFF/, '').replace(/[\r\n\u000b\u000c\u2028\u2029]/g, '').length;

function multipart(meta, body, mime) {
  const b = 'pinkboundary' + Math.random().toString(36).slice(2);
  const blob = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`, body, `\r\n--${b}--`]);
  return { blob, type: `multipart/related; boundary=${b}` };
}
async function upload(meta, body, mime) {
  if (isLocalDev) return mock.create(meta);
  const { blob, type } = multipart(meta, body, mime);
  return (await gfetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${FIELDS}&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': type }, body: blob })).json();
}
// Отдельный закрытый Markdown-снимок для ChatGPT / Google Drive.
// Обновляем только файл с ожидаемыми именем и MIME, чтобы не затронуть рукописи.
export async function upsertMarkdown(name, markdown, existingId = '') {
  const mime = 'text/markdown';
  const blob = new Blob([markdown], { type: mime + ';charset=UTF-8' });
  if (isLocalDev) return mock.create({ name, mimeType: mime });
  let file = null;
  if (existingId) {
    try {
      const found = await fileMeta(existingId);
      if (found.name === name && found.mimeType === mime) file = found;
    } catch (e) {
      if (!String(e.message || '').includes('404')) throw e;
    }
  }
  if (!file) {
    const found = await listQuery("name='" + q(name) + "' and mimeType='" + mime + "' and trashed=false");
    file = found.find((f) => f.name === name && f.mimeType === mime) || null;
  }
  if (!file) return upload({ name, mimeType: mime }, blob, mime + ';charset=UTF-8');
  return (await gfetch('https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(file.id) +
    '?uploadType=media&fields=' + encodeURIComponent(FIELDS), {
    method: 'PATCH', headers: { 'Content-Type': mime + ';charset=UTF-8' }, body: blob
  })).json();
}

export const HOUSE_ARCHIVE_FOLDER = 'Записки Высотки';

async function ownerOnly(id) {
  if (isLocalDev) return;
  const url = DRIVE+'/'+encodeURIComponent(id)+'/permissions';
  let page = '';
  let owner = false;
  do {
    const r = await (await gfetch(url+'?supportsAllDrives=true&fields=nextPageToken,permissions(role,type,deleted)&pageSize=100'+(page?'&pageToken='+encodeURIComponent(page):''))).json();
    for (const p of r.permissions||[]) if (!p.deleted) {
      if (p.role !== 'owner' || p.type !== 'user') throw Error('Папка или файл на Диске доступны не только владелице. Копию не записываю.');
      owner = true;
    }
    page = r.nextPageToken || '';
  } while (page);
  if (!owner) throw Error('Не удалось подтвердить, что копия на Диске будет закрытой.');
}

// Private one-way backup; never matches on the editable title alone.
export async function saveHouseArchiveCopy({id,title,html,rootId,noteRevision, updateOnly=false}) {
  if (!/^[\w-]+$/.test(id||'') || !/^[\w-]+$/.test(rootId||'')) throw Error('Укажите папку книг в настройках Мастерской.');
  await ownerOnly(rootId);
  const dirs = await listQuery(`mimeType='${MIME.folder}' and name='${q(HOUSE_ARCHIVE_FOLDER)}' and '${q(rootId)}' in parents and trashed=false`);
  if (dirs.length>1) throw Error('На Диске несколько папок «Записки Высотки». Копию не меняю.');
  if (updateOnly && !dirs.length) return null;
  const dir = dirs[0] || await ensureFolder(HOUSE_ARCHIVE_FOLDER,rootId);
  if (!dir.id) throw Error('Не удалось открыть папку для записок.');
  await ownerOnly(dir.id);
  const mime = 'text/html';
  // Stable identifier also protects against duplicates after renaming or switching devices.
  const match = "'"+q(dir.id)+"' in parents and trashed=false and appProperties has { key='houseNoteId' and value='"+q(id)+"' }";
  const existing = await listQuery(match,FIELDS+',appProperties');
  if (existing.length > 1) throw Error('У этой записки две копии на Диске. Не перезаписываю ни одну.');
  const name = 'Записка '+id+' — '+String(title||'Без названия').replace(/[\\/\r\n]/g,' ').slice(0,80)+'.html';
  if (updateOnly && !existing.length) return null;
  const rev = typeof noteRevision==='string' && Number.isFinite(Date.parse(noteRevision)) ? new Date(noteRevision).toISOString() : '';
  const meta = {name,mimeType:mime,appProperties:{houseNoteId:id,...(rev?{houseNoteRevision:rev}:{})}};
  const body = new Blob([html],{type:'text/html;charset=UTF-8'});
  if (!existing.length) return upload({...meta,parents:[dir.id]},body,'text/html;charset=UTF-8');
  const f=existing[0];
  if (f.mimeType!==mime || !f.parents?.includes(dir.id)) throw Error('Копия на Диске не совпадает с этой запиской.');
  await ownerOnly(f.id);
  const oldRev=Date.parse(f.appProperties?.houseNoteRevision);
  if (rev && Number.isFinite(oldRev) && oldRev>Date.parse(rev)) throw Error('На Диске уже более свежая копия. Не перезаписываю её.');
  if (isLocalDev) return f;
  const {blob,type}=multipart(meta,body,'text/html;charset=UTF-8');
  return (await gfetch('https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(f.id)+'?uploadType=multipart&fields='+encodeURIComponent(FIELDS)+'&supportsAllDrives=true',{
    method:'PATCH',headers:{'Content-Type':type},body:blob
  })).json();
}

// Новый Google Документ (текст можно передать сразу)
export const createDoc = (name, folderId, text = '') => upload({ name, mimeType: MIME.doc, parents: folderId ? [folderId] : [] }, text || ' ', 'text/plain; charset=UTF-8');
export const uploadFile = (blob, name, folderId) => upload({ name, parents: folderId ? [folderId] : [] }, blob, blob.type || 'application/octet-stream');
export async function createFolder(name, parentId) {
  if (isLocalDev) return mock.create({ name, mimeType: MIME.folder, parents: parentId ? [parentId] : [] });
  return (await gfetch(`${DRIVE}?fields=${FIELDS}&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: MIME.folder, parents: parentId ? [parentId] : [] }) })).json();
}

// Папка name внутри parentId: найти или создать
export async function ensureFolder(name, parentId) {
  if (isLocalDev) return mock.ensureFolder(name, parentId);
  const found = await listQuery(`mimeType='${MIME.folder}' and name='${q(name)}' and '${parentId}' in parents and trashed=false`);
  return found[0] || createFolder(name, parentId);
}
// Файл с Диска как Blob (Google Документ — в формате Word)
export async function fileBlob(file) {
  if (isLocalDev) return new Blob([`(пробный файл) ${file.name}`], { type: 'text/plain' });
  if (file.mimeType === MIME.doc) return (await gfetch(`${DRIVE}/${file.id}/export?mimeType=${encodeURIComponent(MIME.docx)}`)).blob();
  return (await gfetch(`${DRIVE}/${file.id}?alt=media&supportsAllDrives=true`)).blob();
}

// Drive API — другой транспорт, чем Docs API. Только чтение, никакой записи.
export async function exportChapterText(id, { timeout = 15000 } = {}) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(Error('Google Диск не ответил вовремя.')); }, timeout);
  });
  const read = async () => (await gfetch(DRIVE + '/' + encodeURIComponent(id) + '/export?mimeType=text%2Fplain', { signal: controller.signal })).text();
  try { return await Promise.race([read(), deadline]); }
  finally { clearTimeout(timer); }
}

// ---------- редактор главы: прочитать документ со вкладками и записать вкладку ----------
export async function getDoc(id, { timeout = 60000, fields = '' } = {}) {
  if (isLocalDev) return mock.doc(id);
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Google Документы не ответили вовремя.'));
    }, timeout);
  });
  const read = async () => {
    const response = await gfetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}?includeTabsContent=true${fields ? '&fields=' + encodeURIComponent(fields) : ''}`, { signal: controller.signal, cache: 'no-store' });
    return await response.json();
  };
  try { return await Promise.race([read(), deadline]); }
  catch (e) {
    if (controller.signal.aborted) throw new Error('Google Документы не ответили вовремя.');
    throw e;
  } finally { clearTimeout(timer); }
}
// Редактору нужны текст, индексы и стили, а не все объекты/настройки документа.
const CHAPTER_FIELDS = 'documentId,title,revisionId,tabs(tabProperties,documentTab(body(content(startIndex,endIndex,paragraph(paragraphStyle(namedStyleType,alignment,indentFirstLine,indentStart,spaceAbove,spaceBelow,lineSpacing),elements(startIndex,endIndex,textRun(content,textStyle(bold,italic,underline,strikethrough,weightedFontFamily,fontSize,foregroundColor)),inlineObjectElement)),table,tableOfContents,sectionBreak)),namedStyles(styles(namedStyleType,paragraphStyle(namedStyleType,alignment,indentFirstLine,indentStart,spaceAbove,spaceBelow,lineSpacing),textStyle(bold,italic,underline,strikethrough,weightedFontFamily,fontSize,foregroundColor)))),childTabs)';
const FULL_TAB_FIELDS = 'documentId,title,revisionId,tabs(tabProperties,documentTab(body(content),namedStyles),childTabs)';
const chapterReads = new Map();
const temporaryReadError = (e) => e instanceof TypeError || /не ответили вовремя|Google Диск: (?:429|5\d\d)\b/.test(e.message || '');
async function readChapterDoc(id, timeout, retryTimeout) {
  let fields = CHAPTER_FIELDS;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return assertReadableDoc(await getDoc(id, { timeout: attempt ? retryTimeout : timeout, fields }));
    } catch (e) {
      if (e instanceof NeedAuth || attempt) throw e;
      if (/Google Диск: 400\b|неполный/.test(e.message)) fields = FULL_TAB_FIELDS;
      else if (!temporaryReadError(e)) throw e;
    }
  }
}
// Редактор и синхронизация используют один текущий запрос, но не кешируют старый документ.
export async function getChapterDoc(id, { timeout = 15000, retryTimeout = 25000 } = {}) {
  const key = JSON.stringify([id, timeout, retryTimeout]);
  if (chapterReads.has(key)) return chapterReads.get(key);
  const task = readChapterDoc(id, timeout, retryTimeout);
  chapterReads.set(key, task);
  try { return await task; }
  finally { if (chapterReads.get(key) === task) chapterReads.delete(key); }
}
function invalidateChapterReads(id) {
  for (const key of chapterReads.keys()) if (JSON.parse(key)[0] === id) chapterReads.delete(key);
}
export async function docUpdate(id, requests, { revisionId = '' } = {}) {
  if (isLocalDev) return mock.update(id, requests);
  invalidateChapterReads(id);
  try { return await (await gfetch(`https://docs.googleapis.com/v1/documents/${id}:batchUpdate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests, ...(revisionId ? { writeControl: { requiredRevisionId: revisionId } } : {}) }) })).json(); }
  finally { invalidateChapterReads(id); }
}

// новая вкладка документа (глава): возвращает её tabId
export async function docAddTab(id, props) {
  const r = await docUpdate(id, [{ addDocumentTab: { tabProperties: props } }]);
  return r?.replies?.[0]?.addDocumentTab?.tabProperties?.tabId || '';
}

// ---------- «Архив книг»: оглавление, которое пишет ночная программа Google ----------
export async function archiveIndex(name) {
  if (isLocalDev) return ls.get('arch.mock') ? JSON.parse(ls.get('arch.mock')) : null;
  const f = (await listQuery(`name='${q(name)}' and trashed=false`))[0];
  return f ? (await gfetch(`${DRIVE}/${f.id}?alt=media&supportsAllDrives=true`)).json() : null;
}
// копия файла в папку (восстановление из архива — всегда новый файл, оригинал не трогаем)
export async function copyFile(id, name, parentId) {
  if (isLocalDev) return mock.create({ name, mimeType: MIME.doc, parents: parentId ? [parentId] : [] });
  return (await gfetch(`${DRIVE}/${id}/copy?fields=${FIELDS}&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ...(parentId ? { parents: [parentId] } : {}) }) })).json();
}

// ---------- пробный «диск» для проверки на localhost ----------
const mock = (() => {
  const t = '2026-10-05T10:00:00Z';
  const files = [
    { id: 'f_litnet', name: 'Литнет', mimeType: MIME.folder, parents: ['root'] },
    { id: 'd_alp', name: 'Альпийский развод. Он оставил меня умирать', mimeType: MIME.doc, parents: ['f_litnet'], modifiedTime: t },
    { id: 'f_zv', name: 'Звериная тропа', mimeType: MIME.folder, parents: ['f_litnet'] },
    { id: 'd_zv', name: 'Звериная тропа для двоих', mimeType: MIME.docx, parents: ['f_zv'], modifiedTime: t },
    { id: 'd_syn', name: 'Синопсис — идеи', mimeType: MIME.doc, parents: ['f_litnet'], modifiedTime: t },
  ];
  const counts = { d_alp: { total: 312400, tabs: [{ title: 'Глава 1', chars: 15200 }, { title: 'Глава 2', chars: 16800 }] }, d_zv: { total: 188000, tabs: [] } };
  const link = (f) => ({ ...f, webViewLink: `https://docs.google.com/document/d/${f.id}/edit` });
  return {
    query(s) {
      const m = /'([^']+)' in parents/.exec(s);
      if (m) return files.filter((f) => f.parents.includes(m[1])).map(link);
      const n = /name contains '([^']*)'/.exec(s);
      return files.filter((f) => f.mimeType === MIME.folder && (!n || f.name.includes(n[1]))).map(link);
    },
    ensureFolder(name, parent) { const f = files.find((x) => x.mimeType === MIME.folder && x.name === name && x.parents.includes(parent)); return link(f || this.create({ name, mimeType: MIME.folder, parents: [parent] })); },
    search: (n) => files.filter((f) => isDoc(f.mimeType) && f.name.toLowerCase().includes(n.toLowerCase())).map(link),
    meta: (id) => link(files.find((f) => f.id === id) || { id, name: '?', mimeType: MIME.doc, parents: [] }),
    move(id, to) { const f = files.find((x) => x.id === id); if (f) f.parents = [to]; return link(f || { id }); },
    count: (f) => counts[f.id] || { total: 1000, tabs: [] },
    create(meta) { const f = { id: 'm' + Math.random().toString(36).slice(2, 8), modifiedTime: new Date().toISOString(), mimeType: meta.mimeType || 'image/jpeg', ...meta }; files.push(f); return link(f); },
    // пробный документ: вкладки — массивы знаков с оформлением
    doc(id) {
      const tabs = mockTabs(id);
      return { documentId: id, revisionId: 'r' + mockRev, tabs: tabs.map((t) => ({ tabProperties: { tabId: t.id, title: t.title }, documentTab: { body: { content: mockContent(t.chars) } } })) };
    },
    update(id, requests) {
      const tabs = mockTabs(id);
      if (requests[0]?.addDocumentTab) {
        const p = requests[0].addDocumentTab.tabProperties, t = { id: 't.' + Math.random().toString(36).slice(2, 7), title: p.title, chars: [] };
        tabs.splice(p.index ?? tabs.length, 0, t); mockRev++;
        return { documentId: id, replies: [{ addDocumentTab: { tabProperties: { tabId: t.id, title: t.title } } }] };
      }
      for (const r of requests) {
        const k = r.deleteContentRange || r.insertText || r.updateTextStyle;
        if (!k) continue; // стили абзацев пробный документ не хранит
        const tab = tabs.find((t) => t.id === (k.range || k.location).tabId) || tabs[0];
        if (r.deleteContentRange) tab.chars.splice(k.range.startIndex - 1, k.range.endIndex - k.range.startIndex);
        if (r.insertText) tab.chars.splice(k.location.index - 1, 0, ...[...k.text].map((ch) => ({ ch, b: false, i: false })));
        if (r.updateTextStyle) for (let n = k.range.startIndex; n < k.range.endIndex; n++) { const c = tab.chars[n - 1]; if (!c) continue; if ('bold' in k.textStyle) c.b = k.textStyle.bold; if ('italic' in k.textStyle) c.i = k.textStyle.italic; }
      }
      mockRev++;
      return { documentId: id };
    },
  };
})();
let mockRev = 1;
const mockDocs = {};
function mockTabs(id) {
  if (!mockDocs[id]) {
    const mk = (s) => [...s].map((ch) => ({ ch, b: false, i: false }));
    mockDocs[id] = [{ id: 't.syn', title: 'Синопсис', chars: mk('Короткий синопсис.') }, { id: 't.1', title: 'Глава 1', chars: mk('Снег шёл третий день.\nОн вернулся за ней через год.') }, { id: 't.2', title: 'Глава 2', chars: mk('Утро было тихим.') }];
  }
  return mockDocs[id];
}
// знаки вкладки → content как в Docs API (абзацы по \n, куски по оформлению)
function mockContent(chars) {
  const content = [{ endIndex: 1, sectionBreak: {} }];
  let idx = 1, cur = [];
  const flush = () => {
    const els = [];
    for (const c of cur) { const l = els[els.length - 1]; if (l && l.b === c.b && l.i === c.i) l.t += c.ch; else els.push({ t: c.ch, b: c.b, i: c.i }); }
    if (!els.length) els.push({ t: '\n', b: false, i: false }); else els[els.length - 1].t += '\n';
    const len = els.reduce((a, e) => a + e.t.length, 0);
    content.push({ startIndex: idx, endIndex: idx + len, paragraph: { elements: els.map((e) => ({ textRun: { content: e.t, textStyle: { ...(e.b ? { bold: true } : {}), ...(e.i ? { italic: true } : {}) } } })) } });
    idx += len; cur = [];
  };
  for (const c of chars) { if (c.ch === '\n') flush(); else cur.push(c); }
  flush();
  return content;
}
