// Страницы сайта для поисковиков (10.11.2026, владелица: «чтобы сайт по моему имени и книгам выходил на первых страницах»).
// Запускается при публикации lanafreitag.ru (workflow в хранилище lanafreitag, после «Сборки»): node src/scripts/site-seo.mjs out
// Сайт рисуется в браузере из Firestore — поисковик видел почти пустую страницу. Здесь то же содержимое собирается заранее:
//  • главная — готовый текст внутри index.html, заголовок, описание, разметка «Автор» (schema.org Person);
//  • у каждой книги — своя страница /kniga/<адрес>/ с заголовком «Книга — Лана Фрейтаг, читать онлайн», описанием и разметкой «Книга»;
//  • sitemap.xml и robots.txt.
// Браузер потом рисует страницу как обычно (site.js), внешне ничего не меняется. Ссылки ./?kniga= продолжают работать.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { publicContent } from '../site/public.js';
import { bookPath, seoTitle, buildManifest, seoLinks } from '../site/seo-routes.js';
import { pinterestPrivacyPage } from './pinterest-privacy.mjs';
export { seoLinks };
import { renderSite, renderBook, renderPrivacy, findBook, esc, genreOf, bookAuthors } from '../site/content.js';

const OUT = process.argv[2] || 'out';
const ORIGIN = 'https://lanafreitag.ru';
const DOC = 'https://firestore.googleapis.com/v1/projects/dohody-6d6dd/databases/(default)/documents/site/main';

const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/[*_#>]/g, '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 160) => { const t = plain(s); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const T = (b) => plain(String(b.title || '').replace(/\*/g, ''));


export function pageHtml(shell, { title, description, canonical, jsonld, r, manifest = {books:[],privacy:false}, isBook = false, image = '' }) {
  const meta = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:type" content="${isBook ? 'book' : 'website'}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:site_name" content="Лана Фрейтаг">`,
    `<meta property="og:locale" content="ru_RU">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : '',
    `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>`,
    `<script type="application/json" id="seo-public-routes">${JSON.stringify(manifest).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).join('\n');
  let h = shell
    .replace(/<title>[\s\S]*?<\/title>\s*/, '')
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace('</head>', meta + '\n</head>')
    .replace('<header class="top" id="head"></header>', `<header class="top" id="head">${seoLinks(r.head, manifest)}</header>`)
    .replace('<main id="top"></main>', `<main id="top">${seoLinks(r.main, manifest)}</main>`)
    .replace('<footer class="foot" id="foot"></footer>', `<footer class="foot" id="foot">${seoLinks(r.foot, manifest)}</footer>`);
  if (r.colors) h = h.replace('<html lang="ru">', `<html lang="ru" style="--a1:${r.colors.a1};--a2:${r.colors.a2}">`);
  if (isBook) h = h.replace('<body>', '<body class="is-book">');
  return h;
}

export function buildSeo(raw, shell, { origin = ORIGIN, today = new Date().toISOString().slice(0, 10) } = {}) {
  const c = publicContent(raw), name = c.name || 'Лана Фрейтаг', files = {};
  const books = c.books.filter((b) => !b.hidden && findBook(c, b.url || b.id));
  const privacy = renderPrivacy(c, {});
  const manifest = buildManifest(books, !!privacy);
  // Only public, unambiguous profiles of this author. Do not infer identity
  // from arbitrary social links or attach these profiles to other names/origins.
  const officialAuthor = origin === ORIGIN && name === 'Лана Фрейтаг';
  const profiles = [
    'https://litnet.com/ru/lana-freitag-u11343252',
    'https://www.litres.ru/author/lana-freytag/',
    'https://t.me/lanafreitag',
  ];
  const person = { '@type': 'Person', '@id': origin + '/#author', name, url: origin + '/', jobTitle: 'Писательница', description: cut(`${name} — любовные романы: ${books.map(T).join(', ')}.`, 300),
    ...(officialAuthor ? { sameAs: profiles } : {}) };
  const website = { '@type': 'WebSite', '@id': origin + '/#website', name, url: origin + '/', inLanguage: 'ru', publisher: { '@id': person['@id'] }, about: { '@id': person['@id'] } };
  // Derive the catalogue only from the same public manifest as the sitemap.
  const catalogue = { '@type': 'ItemList', '@id': origin + '/#catalogue', name: `Книги · ${name}`, numberOfItems: books.length,
    itemListElement: books.map((b, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@id': origin + bookPath(b) + '#book', url: origin + bookPath(b), name: T(b) } })) };
  // главная: в <base> не нуждается — пути и так от корня
  const home = renderSite(c, {});
  const homeDesc = cut(`${name} — любовные романы: ${books.map((b) => `«${T(b)}»`).join(', ')}. Читать онлайн на Литнете, новости о новых книгах.`);
  files['index.html'] = pageHtml(shell, { title: `${name} — любовные романы, читать онлайн`, description: homeDesc, canonical: origin + '/',
    jsonld: { '@context': 'https://schema.org', '@graph': [website, person, catalogue] }, r: home, manifest, image: origin + '/hero-freitag.jpg' });
  // страницы книг: от корня через <base href="/">, чтобы site.css, site.js и картинки нашлись из /kniga/…/
  const bookShell = shell.replace('<head>', '<head>\n<base href="/">');
  const urls = [{ loc: origin + '/', pri: '1.0' }];
  for (const b of books) {
    const r = renderBook(c, {}, b.url || b.id);
    if (!r) continue;
    const g = genreOf(b);
    const authors = bookAuthors(b, name), byline = authors.join(' + ');
    const author = authors.length === 1 ? person : [person, ...authors.slice(1).map(n => ({ '@type': 'Person', name: n }))];
    const desc = cut(b.tagline ? `${b.tagline} ${plain(b.ann)}` : plain(b.ann) || `${T(b)} — ${g.join(', ').toLowerCase() || 'любовный роман'}. ${authors.length > 1 ? 'Авторы' : 'Автор'} — ${byline}.`);
    const path = bookPath(b);
    files[path.slice(1) + 'index.html'] = pageHtml(bookShell, {
      title: seoTitle(b, name), description: desc, canonical: origin + path, isBook: true, r, manifest,
      jsonld: { '@context': 'https://schema.org', '@type': 'Book', '@id': origin + path + '#book', name: T(b), url: origin + path, mainEntityOfPage: origin + path, inLanguage: 'ru', author,
        ...(g.length ? { genre: g } : {}), ...(plain(b.ann) ? { description: cut(b.ann, 500) } : {}),
        ...(b.series ? { isPartOf: { '@type': 'BookSeries', name: b.series } } : {}), ...(b.age ? { typicalAgeRange: String(b.age).replace(/\D/g, '') + '-' } : {}) },
    });
    urls.push({ loc: origin + path, pri: '0.9' });
  }
  if (privacy) {
    files['privacy/index.html'] = pageHtml(bookShell, { title: privacy.title, description: 'Политика конфиденциальности сайта Ланы Фрейтаг.', canonical: origin + '/privacy/', jsonld: {'@context':'https://schema.org','@type':'WebPage',name:privacy.title,url:origin+'/privacy/'}, r: privacy, manifest });
    urls.push({ loc: origin + '/privacy/', pri: '0.2' });
  }
  // Previously approved scoped Pinterest policy is independent of newsletter policy.
  // Build it every time; it must not disappear during a normal deployment.
  files['pinterest-privacy/index.html'] = pinterestPrivacyPage(origin);
  // Google Search Console: preserve the exact owner-approved public verification
  // artifact on every normal site build; it is not an indexable content page.
  files['google51fb54de2fbd4a1b.html'] = readFileSync(new URL('../site/google51fb54de2fbd4a1b.html', import.meta.url), 'utf8');
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><priority>${u.pri}</priority></url>`).join('\n')}\n</urlset>\n`;
  files['robots.txt'] = `User-agent: *\nDisallow: /admin/\nDisallow: /*?preview\nDisallow: /*?kabinet\n\n# Model-training crawlers only; search crawlers keep the default public policy.\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
  validateSeo(files, manifest, origin);
  return files;
}

// Refuse incomplete generation before the publish workflow copies anything to out/.
export function validateSeo(files, manifest, origin = ORIGIN) {
  const paths = ['/', ...manifest.books.map(k => '/kniga/' + k + '/'), ...(manifest.privacy ? ['/privacy/'] : [])];
  const urls = [...String(files['sitemap.xml'] || '').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  if (urls.length !== paths.length || new Set(urls).size !== paths.length || paths.some(p => !urls.includes(origin+p))) throw new Error('SEO sitemap does not match public routes');
  for (const path of paths) {
    const html = files[path.slice(1)+'index.html'];
    if (!html || !html.includes('<link rel="canonical" href="'+esc(origin+path)+'">')) throw new Error('Missing canonical public page: '+path);
  }
  if (!String(files['robots.txt']||'').includes('Sitemap: '+origin+'/sitemap.xml')) throw new Error('Missing robots sitemap reference');
  const policy = files['pinterest-privacy/index.html'];
  if (!policy || !policy.includes('href="'+esc(origin)+'/pinterest-privacy/"') || !policy.includes('name="robots" content="noindex,follow"')) throw new Error('Missing scoped Pinterest privacy policy');
}

// запуск из workflow
if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await fetch(DOC);
  if (!r.ok) { console.error('Firestore не ответил', r.status, '— страницы для поисковиков не собраны, сайт выложится как обычно'); process.exit(0); }
  const raw = JSON.parse((await r.json()).fields?.json?.stringValue || 'null');
  if (!raw) { console.error('Пустое содержимое сайта'); process.exit(0); }
  const files = buildSeo(raw, readFileSync(`${OUT}/index.html`, 'utf8'));
  for (const [p, body] of Object.entries(files)) { const f = `${OUT}/${p}`; mkdirSync(f.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(f, body); }
  console.log('Страницы для поисковиков:', Object.keys(files).join(', '));
}
