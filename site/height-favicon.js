// Только вкладка Высотки: иконка не относится к глобальному бренду или web app manifest.
const catSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 42 48" fill="none" stroke="#342921" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round">
  <path d="M13 25 C7 20 7 15 13 10 C18 5 15 2 11 3 C8 3.5 7.5 6 9.5 7"/>
  <path d="M13 25 C17 21 23 23 27 19 L27 12 L31.7 15.4 L37 12.7 L36.6 20 C39 23.7 36.7 27.8 32 28.4 L30 34 L33 39 C33.7 40.3 31.2 41.5 30 40 L26 34.8 C23.5 36.1 21 36 18.5 35 L16.5 43 C15.8 45.4 12.4 44.6 13 42 L14 35 C9.5 34 8.8 29 13 25Z"/>
</svg>`;
// SVG встраивается в URI: зеркало сайта копирует JS, JPEG и PNG, но не SVG.
export const heightCat = 'data:image/svg+xml,' + encodeURIComponent(catSvg);
// Та же форма без подложки: плотный квадратный кадр и более четкая линия для 16px.
const svg = catSvg.replace('viewBox="0 0 42 48"', 'viewBox="-0.35 0.3 46.5 46.5"')
  .replace('stroke-width="2.65"', 'stroke-width="3.5"')
  .replace('<path', '<style>@media (prefers-color-scheme: dark){path{stroke:#f4eddf}}</style><path');
export const heightFavicon = 'data:image/svg+xml,' + encodeURIComponent(svg);
const contexts = new WeakMap();

// Страница и проигрыватель могут быть активны одновременно. Возвращаем исходные
// иконки только при закрытии последнего контекста. Apple touch icon не трогаем.
export function setHeightFavicon(owner, enabled, doc = document) {
  let state = contexts.get(doc);
  if (!enabled) {
    if (!state) return;
    state.owners.delete(owner);
    if (state.owners.size) return;
    state.link.remove();
    for (const [marker, icon] of state.original) marker.replaceWith(icon);
    contexts.delete(doc);
    return;
  }
  if (state) { state.owners.add(owner); return; }
  if (!doc.head) return;
  const original = Array.from(doc.head.querySelectorAll('link[rel~="icon"]'), icon => {
    const marker = doc.createComment('site-favicon');
    icon.replaceWith(marker);
    return [marker, icon];
  });
  const link = doc.createElement('link');
  link.rel = 'icon';
  link.type = 'image/svg+xml';
  link.setAttribute('sizes', 'any');
  link.href = heightFavicon;
  doc.head.append(link);
  contexts.set(doc, { owners:new Set([owner]), original, link });
}
