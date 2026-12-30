// Окно ведет в читалку. Если текста пока нет, основой служит опубликованное начало из выпуска.
import { fragBlocks, esc } from './content.js';
export const sampleKey = 'vysotka-01';
const plain = s => String(s || '').replaceAll('*','').trim().replace(/\s+/g,' ').toLowerCase();
export const inHouse = b => plain(b.series) === 'высотка';
export const textAvailable = b => !!b && fragBlocks(b.frag).some(line => line.p);
export const readingHref = b => './?chitat=' + encodeURIComponent(b.url || b.id);
export const readLink = href => '<a class="btn btn-dark" href="' + esc(href) + '">Читать</a>';

export function storyOf(c, art, preview = false) {
  const book = c.books.find(b => !b.hidden && inHouse(b) && plain(b.title) === plain(art.title))
    || (preview && c.books.find(b => inHouse(b) && plain(b.title) === plain(art.title))) || null;
  const entry = book || { id:sampleKey, url:sampleKey, title:art.title, series:'Высотка' };
  return { book, entry, href:textAvailable(book) ? readingHref(book) : readingHref({id:sampleKey}), hook:art.hook };
}

// В проверенном пакете читаем только два массива обычного текста. Код из HTML не исполняется.
export function sampleText(html) {
  const m = html.match(/, book=(\{[^\r\n]+\});\r?\n/);
  if (!m) throw Error('book');
  const { prologue, chapter } = JSON.parse(m[1]);
  for (const part of [prologue,chapter]) {
    if (!Array.isArray(part) || !part.length || !part.every(p => typeof p === 'string')) throw Error('text');
  }
  return ['Пролог', ...prologue, 'Глава 1. Моя недвижимость', 'Неделей раньше', ...chapter].join('\n');
}
