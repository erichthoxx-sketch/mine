// Keep drafts tied to their originating chapter, not the currently displayed editor.
export function createDraftBuffer(write, {schedule = setTimeout, cancel = clearTimeout} = {}) {
  let pending = null, timer;
  const flush = () => {
    cancel(timer);
    const item = pending;
    pending = null;
    if (item) write(item.key, item.draft);
  };
  return {
    flush,
    stage(key, draft) {
      if (pending && pending.key !== key) flush();
      cancel(timer);
      pending = {key, draft};
      timer = schedule(flush, 500);
    }
  };
}
// Apply the acknowledgement only to the exact snapshot sent to Google.
export function completeEditorSave(session, snapshot) {
  session.baseText = snapshot.text;
  session.savedAt = new Date().toTimeString().slice(0, 5);
  session.conflict = false;
  session.dirty = session.html !== snapshot.html;
  return !session.dirty;
}
