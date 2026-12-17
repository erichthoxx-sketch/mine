import { normalize, DEFAULT_CONTENT } from './content.js';

const related = (v) => /высотк|консьержк|vysotka/i.test(String(v || ''));
const reserved = (b) => related(b.series) || related(b.title) || related(b.slug);
const links = (v) => String(v || '').split('\n').filter((s) => !related(s)).join('\n');

// House settings are trusted only as a separate, fresh argument from the gated endpoint.
// Legacy site/main JSON and a cached page can never activate this branch.
export function publicContent(raw, houseV1 = null, now = Date.now()) {
  const c = normalize(raw);
  if (houseV1?.visible === true) {
    const notes = Array.isArray(houseV1.notes) ? houseV1.notes.flatMap(n => {
      const at = Date.parse(n?.publishAt);
      if (!n || typeof n.id !== 'string' || !n.id || typeof n.title !== 'string' || !n.title.trim() ||
          typeof n.text !== 'string' || !n.text.trim() || !Number.isFinite(at) || at > now ||
          (n.status && n.status !== 'published' && n.status !== 'scheduled')) return [];
      return [{id:n.id,title:n.title,text:n.text,publishAt:n.publishAt}];
    }) : [];
    notes.sort((a,b)=>Date.parse(b.publishAt)-Date.parse(a.publishAt));
    return {...c,houseOn:true,houseNotes:notes,
      houseText:typeof houseV1.announcement === 'string' && houseV1.announcement.trim() || DEFAULT_CONTENT.houseText};
  }
  return { ...c, houseOn:false, houseNotes:[], houseText:'', houseDate:'',
    books:c.books.filter(b=>!reserved(b)), foot:links(c.foot), cabBonusItems:links(c.cabBonusItems),
    blocks:c.blocks.filter((k) => !(reserved(k) || related(k.menu) || related(k.label) || related(k.text) || related(k.url))) };
}
