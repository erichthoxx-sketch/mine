// Независимые очереди чтения актуальных глав и расчёта истории.
export function syncQueue() {
  const active = new Map();
  return {
    has: key => active.has(key),
    run(key, task, { force = false } = {}) {
      const previous = active.get(key);
      if (previous) return force ? previous.catch(() => {}).then(() => this.run(key, task, { force: true })) : previous;
      const p = Promise.resolve().then(task);
      active.set(key, p);
      const clear = () => { if (active.get(key) === p) active.delete(key); };
      p.then(clear, clear);
      return p;
    },
  };
}
// Частичный ответ нельзя трактовать как пустую рукопись.
export function assertReadableDoc(doc) {
  if (!doc || !doc.documentId) throw Error('Google вернул неполный документ. Главы не изменены.');
  const valid = tabs => Array.isArray(tabs) && tabs.every(t =>
    !!t.tabProperties?.tabId && Array.isArray(t.documentTab?.body?.content) &&
    (!t.childTabs || valid(t.childTabs)));
  if (doc.tabs?.length ? !valid(doc.tabs) : !Array.isArray(doc.body?.content))
    throw Error('Google вернул неполный текст вкладок. Главы не изменены.');
  return doc;
}
export function sameSnapshot(current, base) {
  return !!current && current.fileId === base.fileId && current.modifiedTime === base.modifiedTime && current.countedAt === base.countedAt;
}
