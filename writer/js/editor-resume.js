// Same-device writing place; only route metadata and numeric positions, never manuscript text.
const KEY = 'workshop.editor.resume.v1:';
const DOC = 'application/vnd.google-apps.document';
const scope = uid => KEY + (uid || 'local');
const storage = () => { try { return globalThis.localStorage; } catch { return null; } };
const list = (uid, store) => {
  try {
    const data = JSON.parse((store || storage())?.getItem(scope(uid)) || '[]');
    return Array.isArray(data) ? data.filter(r => r?.fileId && r?.title && Number.isFinite(r.at)) : [];
  } catch { return []; }
};
const sameChapter = (a, b) => a.fileId === b.fileId &&
  (a.tabId && b.tabId ? a.tabId === b.tabId : a.title === b.title);
export function readWritingPlace(uid, ref, store) {
  return list(uid, store).find(r => sameChapter(r, ref)) || null;
}
export function saveWritingPlace(uid, {fileId, tabId = '', title, position = null, y = null, at = Date.now()}, store) {
  if (!fileId || !title) return false;
  const rs = list(uid, store), old = rs.find(r => sameChapter(r, {fileId, tabId, title}));
  try {
    const dest = store || storage();
    if (!dest) return false;
    dest.setItem(scope(uid), JSON.stringify([{fileId, tabId:tabId || old?.tabId || '', title,
      at, position:position ?? old?.position ?? null, y:y ?? old?.y ?? null},
      ...rs.filter(r => !sameChapter(r,{fileId,tabId,title}))].slice(0,120)));
    return true;
  } catch { return false; }
}

export function recentWriting(uid, books, store) {
  for (const r of list(uid, store)) {
    const book = books.find(b => b.fileId === r.fileId && (!b.mimeType || b.mimeType === DOC) && !b.archived);
    if (!book) continue;
    const tabs = Array.isArray(book.tabs) ? book.tabs : [];
    const exact = r.tabId ? tabs.find(t => t.tabId === r.tabId) : null;
    // The local title is a fallback for old catalogues with no stable IDs.
    // Once a different ID is known for that title, never redirect to it.
    const named = tabs.find(t => t.title === r.title && (!r.tabId || !t.tabId));
    if ((r.tabId && tabs.length && tabs.every(t => t.tabId) && !exact) ||
        (tabs.length && !exact && !named && !r.tabId)) continue;
    const title = exact?.title || named?.title || r.title;
    return {book, title, tabId:exact?.tabId || r.tabId || '', to:'/ed/'+encodeURIComponent(book.id)+'/'+encodeURIComponent(title)};
  }
  return null;
}

export function writingPosition(editor, selection = editor.ownerDocument.getSelection()) {
  const node = selection?.anchorNode;
  if (!node || !selection.isCollapsed || !editor.contains(node)) return null;
  try {
    let block = node;
    while (block && block !== editor && block.parentNode !== editor) block = block.parentNode;
    const all = [...editor.childNodes];
    let index = all.indexOf(block);
    // Browser may place the caret between two paragraphs on the editor itself.
    if (node === editor) {
      index = Math.min(selection.anchorOffset, all.length - 1);
      return index < 0 ? null : {index, offset:selection.anchorOffset === all.length ? (all[index].textContent || '').length : 0};
    }
    if (index < 0) return null;
    const range = editor.ownerDocument.createRange();
    range.selectNodeContents(block);
    range.setEnd(node, selection.anchorOffset);
    return {index, offset:range.toString().length};
  } catch { return null; }
}

export function restoreWritingCaret(editor, position) {
  if (!position || !Number.isInteger(position.index) || position.index < 0 ||
      !Number.isInteger(position.offset) || position.offset < 0) return false;
  const block = editor.childNodes[position.index];
  if (!block) return false;
  const doc = editor.ownerDocument;
  try {
    let left = position.offset, node = null, last = null;
    const walker = block.nodeType === 3 ? null : doc.createTreeWalker(block,4);
    let next = walker ? walker.nextNode() : block;
    while (next) {
      last = next;
      if (left <= next.length) { node = next; break; }
      left -= next.length;
      next = walker?.nextNode();
    }
    const range = doc.createRange();
    if (node) range.setStart(node,left);
    else if (last) range.setStart(last,last.length);
    else {range.selectNodeContents(block);range.collapse(true);}
    range.collapse(true);
    editor.focus({preventScroll:true});
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  } catch { return false; }
}

let active = null;
export function bindWritingPlace(editor, meta, uid) {
  const doc = editor.ownerDocument, win = doc.defaultView;
  if (!win || !meta.fileId || !meta.title) return;
  if (active?.editor === editor) return;
  active?.stop();
  const saved = readWritingPlace(uid, meta);
  let frame = 0, timer = 0, restoring = true, pending = {position:saved?.position, y:saved?.y};
  const write = () => {
    win.clearTimeout(timer); timer = 0;
    saveWritingPlace(uid,{...meta,...pending});
  };
  const capture = () => {
    if (restoring || !editor.isConnected) return;
    const position = writingPosition(editor);
    if (position) pending.position = position;
    if (Number.isFinite(win.scrollY)) pending.y = Math.max(0,Math.round(win.scrollY));
    if (!timer) timer = win.setTimeout(write,250);
  };
  const stop = () => {
    win.cancelAnimationFrame(frame);
    if (timer) write();
    doc.removeEventListener('selectionchange',capture);
    win.removeEventListener('scroll',capture);
    win.removeEventListener('pagehide',write);
    editor.removeEventListener('input',capture);
    editor.removeEventListener('focusout',capture);
  };
  active = {editor,stop};
  write(); // a genuine, loaded chapter counts even if no text is edited
  frame = win.requestAnimationFrame(() => {
    restoring = false;
    if (!editor.isConnected || active?.editor !== editor || !saved) return;
    // Restoring selection on a phone can summon the keyboard; preserve the viewport instead.
    if (saved.position && !win.matchMedia?.('(pointer: coarse)').matches) {
      if (doc.activeElement === doc.body || doc.activeElement === editor) restoreWritingCaret(editor,saved.position);
    }
    if (Number.isFinite(saved.y) && saved.y >= 0) win.scrollTo(0,saved.y);
  });
  doc.addEventListener('selectionchange',capture);
  win.addEventListener('scroll',capture,{passive:true});
  win.addEventListener('pagehide',write);
  editor.addEventListener('input',capture);
  editor.addEventListener('focusout',capture);
}

