import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSeo, seoLinks } from '../scripts/site-seo.mjs';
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
