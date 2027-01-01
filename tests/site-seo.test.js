import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSeo, seoLinks, validateSeo } from '../scripts/site-seo.mjs';
import { DEFAULT_CONTENT, renderBook, renderReader } from '../site/content.js';

test('две подписи у «Звериной тропы» в карточке, фрагменте и поиске, остальные романы с одной подписью', () => {
  const raw = structuredClone(DEFAULT_CONTENT);
  const slug = 'zverinaya-tropa-dlya-dvoih', byline = 'Лана Фрейтаг + РАЗИАЙКЕ';
  const book = raw.books.find(b => b.slug === slug);
  Object.assign(book, { frag: 'Глава 1\n\nПроверка фрагмента.', litnet: '' });
  const files = buildSeo(raw, readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'));
  for (const b of raw.books) {
    const page = files[`kniga/${b.slug}/index.html`];
    const schema = JSON.parse(page.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    const both = b === book;
    assert.deepEqual([schema.author].flat().map(a => a.name), both ? [raw.name, 'РАЗИАЙКЕ'] : [raw.name]);
    assert.ok(page.includes(`class="bk-author">${both ? byline : raw.name}<`));
    assert.equal(page.match(/<title>[^<]+/)[0].includes(byline), both);
  }
  const reader = renderReader(raw, {}, slug), card = renderBook(raw, {}, slug);
  for (const x of [reader, card]) {
    assert.ok(x.title.includes(byline));
    assert.ok(x.main.includes(byline));
    assert.match(x.main, /litnet.com\/ru\/reader\/zverinaya-tropa-dlya-dvoih-b627091/);
  }
  assert.equal(raw.name, 'Лана Фрейтаг');
  assert.match(files['index.html'], /<title>Лана Фрейтаг — любовные романы/);
  book.slug = 'drugaya-kniga';
  assert.doesNotMatch(renderBook(raw, {}, book.id).title, /РАЗИАЙКЕ/);
});

test('страницы для поисковиков: главная и книги с текстом, заголовком, описанием, разметкой; sitemap и robots', () => {
  const shell = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const files = buildSeo(DEFAULT_CONTENT, shell, { today: '2026-11-10' });
  const home = files['index.html'];
  assert.match(home, /<title>[^<]+ — любовные романы, читать онлайн<\/title>/);
  assert.match(home, /application\/ld\+json/);
  assert.ok(!home.includes('<main id="top"></main>')); // текст уже в странице
  const books = Object.keys(files).filter((k) => k.startsWith('kniga/'));
  assert.ok(books.length >= 1);
  const page = files[books[0]];
  assert.match(page, /<base href="\/">/);
  assert.match(page, /"@type":"Book"/);
  assert.match(page, /<link rel="canonical" href="https:\/\/lanafreitag\.ru\/kniga\/[^"]+\/">/);
  assert.ok(!/<title>[^<]*\*/.test(page)); // без звёздочек курсива в заголовке
  assert.match(files['sitemap.xml'], /<loc>https:\/\/lanafreitag\.ru\/kniga\//);
  assert.match(files['robots.txt'], /Disallow: \/admin\/[\s\S]*Sitemap: https:\/\/lanafreitag\.ru\/sitemap\.xml/);
  assert.equal(seoLinks('<a href="./?kniga=abc">'), '<a href="/kniga/abc/">');
});

import { renderSite } from '../site/content.js';
test('«Письмо автору» в «Об авторе»: только когда подключён сервис писем и форма не выключена', () => {
  const about = { id: 'ka', type: 'about', label: 'Об авторе', title: 'Я', text: 'Текст', msgOn: true };
  const base = { ...DEFAULT_CONTENT, blocks: [about] };
  assert.ok(!renderSite(base).main.includes('data-letter'));
  const on = renderSite({ ...base, mailUrl: 'https://functions.yandexcloud.net/x' }).main;
  assert.match(on, /data-letter-form/); assert.match(on, /Написать мне/); assert.match(on, /name="site"/); // ловушка для ботов
  assert.ok(!renderSite({ ...base, mailUrl: 'https://f/x', blocks: [{ ...about, msgOn: false }] }).main.includes('data-letter'));
});

test('скрытый цикл не виден в старой копии сайта, оглавлении, поиске и по прямой ссылке', async () => {
  const { publicContent } = await import('../site/public.js');
  const { renderSite, renderBook, renderReader } = await import('../site/content.js');
  const raw = structuredClone(DEFAULT_CONTENT);
  raw.houseOn = true;
  raw.houseNotes = [{id:'n1',title:'Закрытая записка',text:'Текст записки'}];
  raw.books.push({ id:'n2', title:'Тестовая рукопись', series:'Высотка', frag:'Текст записки' });
  const c = publicContent(raw);
  const pages = buildSeo(raw, readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'));
  const pattern = /высотк|консьержк|vysotka|закрытая записка|текст записки|тестовая рукопись/i;
  assert.doesNotMatch(Object.values(pages).join(''), pattern);
  assert.doesNotMatch(renderSite(c, {}).main, pattern);
  assert.equal(renderBook(c, {}, 'n2'), null);
  assert.equal(renderReader(c, {}, 'n2'), null);
  assert.equal(raw.houseNotes.length, 1);
});

import { buildManifest, parseManifest, publishedHref, canonicalBook, seoTitle } from '../site/seo-routes.js';
test('SSR manifest lists exactly the actually emitted public book routes, and both render paths use them', ()=>{
  const raw=structuredClone(DEFAULT_CONTENT);
  raw.books.push({...raw.books[0],id:'draft-seo',slug:'draft-seo',url:'draft-seo',title:'NEVER_PUBLIC_SEO',hidden:true});
  const pages=buildSeo(raw,readFileSync(new URL('../site/index.html',import.meta.url),'utf8'));
  const manifest=parseManifest(pages['index.html'].match(/<script type="application\/json" id="seo-public-routes">([^<]+)<\/script>/)[1]);
  assert.ok(manifest.books.length>=3);
  assert.deepEqual(manifest.books.map(k=>'kniga/'+k+'/index.html').sort(),Object.keys(pages).filter(p=>p.startsWith('kniga/')).sort());
  assert.doesNotMatch(Object.values(pages).join(''),/NEVER_PUBLIC_SEO|draft-seo/);
  for(const key of manifest.books) {
    assert.equal(publishedHref('./?kniga='+key, manifest),'/kniga/'+key+'/');
    assert.equal(canonicalBook({url:key},manifest),'/kniga/'+key+'/');
  }
  assert.equal(publishedHref('./?kniga=new-not-in-build',manifest),'./?kniga=new-not-in-build');
  assert.equal(canonicalBook({url:'new-not-in-build'},manifest),'/?kniga=new-not-in-build');
  assert.equal(publishedHref('./?kniga=alpiyskiy-razvod&utm_source=a',manifest),'./?kniga=alpiyskiy-razvod&utm_source=a');
  assert.equal(publishedHref('./?chitat=alpiyskiy-razvod',manifest),'./?chitat=alpiyskiy-razvod');
  assert.equal(publishedHref('https://other.example/?kniga=alpiyskiy-razvod',manifest),'https://other.example/?kniga=alpiyskiy-razvod');
  assert.equal(publishedHref('./?kniga=../../admin',manifest),'./?kniga=../../admin');
  assert.deepEqual(parseManifest('{bad'),{books:[],privacy:false});
  assert.throws(()=>buildManifest([{url:'../admin'}],false),/Invalid/);
  assert.throws(()=>buildManifest([{url:'abc'},{url:'abc'}],false),/duplicate/);
});
test('privacy pages are separate: static canonical, approved Pinterest text and no indexing of the latter',()=>{
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const pages=buildSeo(DEFAULT_CONTENT,shell);
  assert.match(pages['privacy/index.html'],/rel="canonical" href="https:\/\/lanafreitag\.ru\/privacy\//);
  assert.match(pages['index.html'],/href="\/privacy\/"/);
  assert.match(pages['sitemap.xml'],/<loc>https:\/\/lanafreitag\.ru\/privacy\/<\/loc>/);
  assert.doesNotMatch(pages['sitemap.xml'],/\?privacy|pinterest-privacy|<lastmod>/);
  const pin=pages['pinterest-privacy/index.html'];
  assert.match(pin,/Pinterest не получает адреса подписчиков/);
  assert.doesNotMatch(pin,/[Ёё]/,'публичная политика использует е');
  assert.match(pin,/name="robots" content="noindex,follow"/);
  assert.match(pin,/rel="canonical" href="https:\/\/lanafreitag\.ru\/pinterest-privacy\//);
  assert.doesNotMatch(pin,/113843691|<script|litnet\.com|litgorod/);
  assert.equal((pin.match(/<h1>/g)||[]).length,1);
});
test('book title and author identity are consistent with static schema',()=>{
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const pages=buildSeo(DEFAULT_CONTENT,shell);
  for(const b of DEFAULT_CONTENT.books){
    const p=pages['kniga/'+(b.url||b.slug||b.id)+'/index.html'];
    if(!p) continue;
    const schema=JSON.parse(p.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    assert.match(schema['@id'],/#book$/);
    assert.equal([schema.author].flat()[0]['@id'],'https://lanafreitag.ru/#author');
    assert.match(p,/<title>[^<]+любовный роман[^<]*читать онлайн<\/title>/);
  }
  // Existing reader paths and definitions are intentionally untouched.
});
test('client rendering uses manifest and does not overwrite the canonical SEO title on direct pages',()=>{
  const site=readFileSync(new URL('../site/site.js',import.meta.url),'utf8');
  assert.match(site,/parseManifest\(document\.getElementById\('seo-public-routes'\)/);
  assert.match(site,/!preview && !LOCAL/);
  assert.match(site,/publishedHref\(old, publishedRoutes\)/);
  assert.match(site,/staticCanonical === location\.origin \+ effectiveCanonical/);
  assert.match(site,/seoTitle\(visibleBook/);
  assert.match(site,/canonicalBook\(visibleBook, publishedRoutes\)/);
});

test('release validation rejects missing public files, bad canonical, or lost Pinterest policy',()=>{
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const pages=buildSeo(DEFAULT_CONTENT,shell);
  const manifest=parseManifest(pages['index.html'].match(/<script type="application\/json" id="seo-public-routes">([^<]+)<\/script>/)[1]);
  assert.doesNotThrow(()=>validateSeo(pages,manifest));
  const missing={...pages};delete missing['pinterest-privacy/index.html'];
  assert.throws(()=>validateSeo(missing,manifest),/Pinterest/);
  const book='kniga/'+manifest.books[0]+'/index.html';
  assert.throws(()=>validateSeo({...pages,[book]:pages[book].replace('rel="canonical"','rel="bad"')},manifest),/Missing canonical/);
  assert.throws(()=>validateSeo({...pages,'sitemap.xml':pages['sitemap.xml'].replace('</urlset>','<url><loc>https://lanafreitag.ru/hidden/</loc></url></urlset>')},manifest),/sitemap/);
});

test('Google Search Console verification file persists through normal SEO build',()=>{
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const files=buildSeo(DEFAULT_CONTENT,shell);
  const name='google51fb54de2fbd4a1b.html';
  assert.equal(files[name],readFileSync(new URL('../site/'+name,import.meta.url),'utf8'));
  assert.equal(files[name],'google-site-verification: '+name);
  assert.ok(!files['sitemap.xml'].includes(name));
});

test('GEO: official public author profiles are linked without coupling coauthors or other identities', () => {
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const pages=buildSeo(DEFAULT_CONTENT,shell);
  const parse=html=>JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  const home=parse(pages['index.html'])['@graph'];
  const person=home.find(n=>n['@type']==='Person');
  assert.deepEqual(person.sameAs,[
    'https://litnet.com/ru/lana-freitag-u11343252',
    'https://www.litres.ru/author/lana-freytag/',
    'https://t.me/lanafreitag'
  ]);
  assert.equal(home.find(n=>n['@type']==='WebSite').publisher['@id'],person['@id']);
  const tropa=parse(pages['kniga/zverinaya-tropa-dlya-dvoih/index.html']);
  assert.equal(tropa.author[0]['@id'],person['@id']);
  assert.deepEqual(tropa.author[0].sameAs,person.sameAs);
  assert.equal(tropa.author[1].name,'РАЗИАЙКЕ');
  assert.equal(tropa.author[1].sameAs,undefined);
  assert.equal(tropa.author[1]['@id'],undefined);
  assert.equal(tropa.mainEntityOfPage,tropa.url);
  const other=parse(buildSeo({...DEFAULT_CONTENT,name:'Другой автор'},shell)['index.html'])['@graph'].find(n=>n['@type']==='Person');
  assert.equal(other.sameAs,undefined);
  const preview=parse(buildSeo(DEFAULT_CONTENT,shell,{origin:'https://test.example'})['index.html'])['@graph'].find(n=>n['@type']==='Person');
  assert.equal(preview.sameAs,undefined);
});

test('GEO: catalogue references exactly the public canonical book entities, not hidden books', () => {
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const raw=structuredClone(DEFAULT_CONTENT);
  raw.books.push({...raw.books[0],id:'geo-hidden-fixture',slug:'geo-hidden-fixture',url:'geo-hidden-fixture',title:'GEO_HIDDEN_FIXTURE',hidden:true});
  const pages=buildSeo(raw,shell);
  const parse=html=>JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  const list=parse(pages['index.html'])['@graph'].find(n=>n['@type']==='ItemList');
  const books=Object.entries(pages).filter(([key])=>key.startsWith('kniga/')).map(([,html])=>parse(html));
  assert.equal(list.numberOfItems,books.length);
  assert.equal(list.itemListElement.length,books.length);
  assert.deepEqual(list.itemListElement.map(x=>x.item['@id']).sort(),books.map(b=>b['@id']).sort());
  assert.deepEqual(list.itemListElement.map(x=>x.position),books.map((_,i)=>i+1));
  assert.doesNotMatch(JSON.stringify(list),/geo-hidden-fixture|GEO_HIDDEN_FIXTURE/);
  for(const entry of list.itemListElement) {
    const book=books.find(b=>b['@id']===entry.item['@id']);
    assert.equal(entry.item.name,book.name);
    assert.equal(entry.item.url,book.url);
  }
});

test('GEO: training opt-out leaves search defaults, private route disallows and sitemap intact', () => {
  const shell=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
  const { 'robots.txt':robots }=buildSeo(DEFAULT_CONTENT,shell);
  assert.match(robots,/User-agent: \*\nDisallow: \/admin\/\nDisallow: \/\*\?preview\nDisallow: \/\*\?kabinet\n/);
  assert.match(robots,/User-agent: GPTBot\nDisallow: \/\n/);
  assert.match(robots,/User-agent: ClaudeBot\nDisallow: \/\n/);
  assert.doesNotMatch(robots,/User-agent: (OAI-SearchBot|Claude-SearchBot|PerplexityBot|Googlebot|YandexBot|bingbot)/i);
  assert.match(robots,/Sitemap: https:\/\/lanafreitag\.ru\/sitemap\.xml/);
});
