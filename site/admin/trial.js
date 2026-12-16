// Проверяем доступ тем же входом. После чтения исходной версии ни одна
// операция редактора не уходит в хранилище сайта. Коды и подписчицы не загружаются.
export function trialStore(source) {
  let snapshot, codes = {}, wins = [];
  const clear = () => { snapshot = null; codes = {}; wins = []; };
  return {
    local: true,
    onUser: (cb) => source.onUser((u) => { clear(); cb(u); }),
    signIn: (...args) => source.signIn(...args),
    signOut: () => source.signOut(),
    reset: (...args) => source.reset(...args),
    async load() {
      if (!snapshot) {
        const d = await source.load({ readOnly:true });
        if (d.owner !== 'me') return { owner:'other' };
        snapshot = structuredClone(d);
        snapshot.imgs ||= {};
      }
      return structuredClone(snapshot);
    },
    async saveContent(content) { snapshot.content = structuredClone(content); },
    async putImg(k, img) { snapshot.imgs[k] = img; },
    async delImg(k) { delete snapshot.imgs[k]; },
    async listSubs() { return []; },
    async delSub() {},
    async listRaffle() { return []; },
    async listWins() { return structuredClone(wins); },
    async getCodes() { return structuredClone(codes); },
    async setCodes(id, list) { codes[id] = [...list]; },
    async award(win) {
      if (codes[win.book]?.[0] !== win.code || wins.some((x) => x.week === win.week)) throw Error('changed');
      wins.push(structuredClone(win));
      codes[win.book].shift();
      return [...codes[win.book]];
    },
  };
}
