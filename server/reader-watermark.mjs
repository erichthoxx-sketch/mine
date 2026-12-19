// Trusted Node server only. Never import from the public site bundle.
import { randomBytes } from 'node:crypto';
import { buildLicensedEpub } from './reader-epub.mjs';

const CODE = /^LF-(?:[0-9A-F]{4}-){4}[0-9A-F]{4}$/;
const DENIED = () => Object.assign(new Error('Reader access denied'), {code:'READER_ACCESS_DENIED'});
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value);
const newCode = () => 'LF-' + randomBytes(10).toString('hex').toUpperCase().match(/.{4}/g).join('-');
const escapeHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HEADERS = Object.freeze({'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'});

function validateChapter(chapter, edition, chapterId) {
  if (!chapter || chapter.editionId !== edition || chapter.id !== chapterId ||
      typeof chapter.title !== 'string' || typeof chapter.body !== 'string' || !chapter.body.trim()) {
    throw new Error('Authorized chapter is unavailable');
  }
  return chapter;
}

function validateEdition(book, editionId) {
  if (!book || book.editionId!==editionId || book.complete!==true || !Array.isArray(book.chapterIds) ||
      !Array.isArray(book.chapters) || !book.chapterIds.length || book.chapterIds.length!==book.chapters.length ||
      new Set(book.chapterIds).size!==book.chapterIds.length || !book.chapterIds.every(id)) {
    throw Error('Complete authorized edition is unavailable');
  }
  book.chapters.forEach((chapter,i)=>validateChapter(chapter,editionId,book.chapterIds[i]));
  return book;
}

/**
 * The caller supplies the authenticated server principal, never a request-supplied buyer ID.
 * authorize({principal,editionId,chapterId,format}) returns a canonical
 * opaque grant ID and matching editionId on an active entitlement, otherwise falsy.
 * reserveMark({grantId,editionId,candidateCode}) atomically returns the current
 * code or inserts the candidate. A code collision in a different tuple returns null.
 * loadChapter({editionId,chapterId}) reads from non-public storage, only after authorization.
 * For format 'epub', chapterId must be null/omitted, authorize must explicitly
 * authorize the whole edition and loadEdition must supply a complete ordered
 * snapshot with chapterIds from the edition manifest. EPUB is optional.
 */
export function createReaderDelivery({authorize,reserveMark,loadChapter,loadEdition,epubOptions}) {
  if (![authorize,reserveMark,loadChapter].every(fn=>typeof fn === 'function')) {
    throw new TypeError('Reader delivery requires authorization, mark storage and content storage');
  }
  return async function deliver({principal,editionId,chapterId=null,format = 'reader'} = {}) {
    const full = format==='epub';
    if (!principal || !id(editionId) || (!full && (!id(chapterId)||!['reader','txt'].includes(format))) ||
        (full && (chapterId!==null || typeof loadEdition!=='function'))) throw DENIED();
    const grant = await authorize({principal,editionId,chapterId,format});
    if (!grant || grant.editionId !== editionId || !id(grant.grantId) || (full && grant.fullEditionDownload!==true)) throw DENIED();
    const source = full ? validateEdition(await loadEdition({editionId}),editionId)
      : validateChapter(await loadChapter({editionId,chapterId}),editionId,chapterId);
    let code;
    for (let attempt=0;attempt<3;attempt++) {
      code = await reserveMark({grantId:grant.grantId,editionId,candidateCode:newCode()});
      if (code !== null) break;
    }
    if (!CODE.test(code || '')) throw new Error('Reader mark could not be issued');
    if (full) {
      return {headers:{...HEADERS,'Content-Type':'application/epub+zip','Content-Disposition':'attachment; filename="lana-book.epub"'},
        body:await buildLicensedEpub(source,code,epubOptions)};
    }
    const chapter=source;
    const label='Код экземпляра: '+code;
    if (format==='txt') {
      return {headers:{...HEADERS,'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="lana-chapter.txt"'},
        body:chapter.title+'\n\n'+chapter.body+'\n\n'+label+'\n'};
    }
    const prose=escapeHtml(chapter.body).replace(/\r?\n/g,'<br>\n');
    return {headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8'},
      body:`<section class="licensed-chapter" lang="ru"><h1>${escapeHtml(chapter.title)}</h1>\n<div class="licensed-prose" data-quote-source>${prose}</div>\n<footer class="licensed-mark"><small>${escapeHtml(label)}</small></footer></section>`};
  };
}

