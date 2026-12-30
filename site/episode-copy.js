// Только обращения интерфейса к читательнице: не трогаем реплики, главы,
// состояние игры или зашифрованные файлы. Точные контексты известной разметки.
const copy = [
  ["ui.saved.textContent='Здесь будут твои закладки.';",
    "ui.saved.textContent='Здесь будут ваши закладки.';"],
  ["note('Выбери момент, с которого хочешь пойти другим путем. Новая закладка заменит старую.');",
    "note('Выберите момент, с которого хотите пойти другим путем. Новая закладка заменит старую.');"],
  ["note('Что Роман мог разглядеть в окне? Попробуй прочитать последнюю строчку.');",
    "note('Что Роман мог разглядеть в окне? Попробуйте прочитать последнюю строчку.');"]
];

// Вызывается только после проверки целостности исходного readerBlob.
// Для незнакомой версии ничего не подменяем, в том числе частично.
export async function formalEpisodeBlob(blob) {
  const html = await blob.text();
  if (!copy.every(([old]) => {
    const i = html.indexOf(old);
    return i >= 0 && html.indexOf(old,i+old.length) < 0;
  })) return blob;
  let formal = html;
  for (const [old, replacement] of copy) formal = formal.replace(old,replacement);
  return new Blob([formal],{type:blob.type});
}
