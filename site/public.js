import { normalize } from './content.js';

// Старая настройка houseOn могла остаться в сохранённой копии. Пока цикл
// готовится, его можно смотреть только в редакторе и в пробном режиме.
export function publicContent(raw) {
  const c = normalize(raw);
  const related = (v) => /высотк|консьержк|vysotka/i.test(String(v || ''));
  const reserved = (b) => related(b.series) || related(b.title) || related(b.slug);
  const listed = c.books.filter((b) => !reserved(b));
  const links = (v) => String(v || '').split('\n').filter((s) => !related(s)).join('\n');
  return { ...c, houseOn:false, houseNotes:[], houseText:'', houseDate:'',
    books:listed, foot:links(c.foot), cabBonusItems:links(c.cabBonusItems),
    blocks:c.blocks.filter((k) => !(reserved(k) || related(k.menu) || related(k.label) || related(k.text) || related(k.url))) };
}
