// EPUB 3.3 assembly for the trusted server only.
// Format reference: https://www.w3.org/TR/epub-33/
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const MIME='application/epub+zip';
const MARK=/^LF-(?:[0-9A-F]{4}-){4}[0-9A-F]{4}$/;
let constructorPromise;

// The checked-in JSZip UMD distribution is not an ES module. Load only these
// pinned repository bytes using its CommonJS export, without patching globals.
export async function newVendorZip() {
  constructorPromise ||= readFile(new URL('../js/vendor/jszip.min.js',import.meta.url),'utf8').then(source=>{
    const mod={exports:{}};
    const sandbox={module:mod,exports:mod.exports,Uint8Array,ArrayBuffer,Buffer,setImmediate,setTimeout,clearTimeout};
    runInNewContext(source,sandbox,{filename:'vendored-jszip.js',timeout:1000});
    if (typeof mod.exports!=='function') throw Error('Vendored ZIP library unavailable');
    return mod.exports;
  });
  const Zip=await constructorPromise;
  return new Zip();
}
const xml = s => {
  if(typeof s!=='string' || /[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(s)) throw Error('Invalid EPUB text');
  return s.replace(/[&<>"'\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;','\r':'&#13;'}[c]));
};
const decl='<?xml version="1.0" encoding="UTF-8"?>\n';
const xhtml=(title,language,main)=>decl+`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${language}" lang="${language}"><head><title>${xml(title)}</title></head><body>${main}</body></html>`;

export async function buildLicensedEpub(book,code,{createZip=newVendorZip}={}) {
  if (!MARK.test(code)) throw Error('Edition mark is required');
  if (typeof book?.title !== 'string' || !book.title.trim() || typeof book.editionId !== 'string') throw Error('Edition metadata unavailable');
  const timestamp=new Date(book.modifiedAt);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(book.modifiedAt) || !Number.isFinite(timestamp.getTime())) throw Error('Edition modification date unavailable');
  const modified=timestamp.toISOString().replace(/\.\d{3}Z$/,'Z');
  const language=book.language || 'ru';
  if(!/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(language)) throw Error('Invalid edition language');
  const zip=await createZip();
  const date=new Date('2000-01-01T00:00:00Z'); // No recipient-specific clock data in archive headers.
  const file=(path,text,compression='DEFLATE')=>zip.file(path,text,{compression,date,createFolders:false});
  file('mimetype',MIME,'STORE');
  file('META-INF/container.xml',decl+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const chapters=book.chapters.map((chapter,i)=>({...chapter,name:`chapter-${i+1}`}));
  const colophon='Код экземпляра';
  file('EPUB/nav.xhtml',xhtml('Оглавление',language,`<nav epub:type="toc" id="toc"><h1>Оглавление</h1><ol>${chapters.map(c=>`<li><a href="${c.name}.xhtml">${xml(c.title)}</a></li>`).join('')}<li><a href="colophon.xhtml">${colophon}</a></li></ol></nav>`));
  for (const c of chapters) file(`EPUB/${c.name}.xhtml`,xhtml(c.title,language,`<main><h1>${xml(c.title)}</h1><div xml:space="preserve" style="white-space:pre-wrap">${xml(c.body)}</div></main>`));
  file('EPUB/colophon.xhtml',xhtml(colophon,language,`<section epub:type="colophon"><h1>${colophon}</h1><p>${xml(code)}</p></section>`));
  const publicationId='urn:lanafreitag:edition:'+encodeURIComponent(book.editionId);
  file('EPUB/package.opf',decl+`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${language}" prefix="lf: https://lanafreitag.ru/ns/reader-edition#">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:identifier id="pub-id">${xml(publicationId)}</dc:identifier><dc:title>${xml(book.title)}</dc:title><dc:language>${language}</dc:language>
  <meta property="dcterms:modified">${modified}</meta><meta property="lf:instance-code">${xml(code)}</meta></metadata>
  <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  ${chapters.map(c=>`<item id="${c.name}" href="${c.name}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
  <item id="colophon" href="colophon.xhtml" media-type="application/xhtml+xml"/></manifest>
  <spine>${chapters.map(c=>`<itemref idref="${c.name}"/>`).join('')}<itemref idref="colophon"/></spine></package>`);
  return zip.generateAsync({type:'uint8array',compression:'DEFLATE',platform:'DOS'});
}

