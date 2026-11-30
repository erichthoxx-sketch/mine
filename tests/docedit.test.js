import test from 'node:test';
import assert from 'node:assert/strict';
import { findTab, contentToBlocks, blocksText, contentEnd, saveRequests, textStats, namedStylesOf } from '../writer/js/docedit.js';

const P = (s, e, elements, ps = {}) => ({ startIndex: s, endIndex: e, paragraph: { elements, paragraphStyle: ps } });
const R = (content, textStyle = {}) => ({ textRun: { content, textStyle } });
const content = [
  { endIndex: 1, sectionBreak: {} },
  P(1, 9, [R('Глава 1\n', { bold: true })], { namedStyleType: 'HEADING_1', alignment: 'CENTER' }),
  P(9, 22, [R('Он '), R('вернулся', { italic: true, underline: true }), R('.\n')], { indentFirstLine: { magnitude: 36, unit: 'PT' }, alignment: 'JUSTIFIED' }),
  P(22, 28, [R('Снег.\n', { strikethrough: true, fontSize: { magnitude: 14, unit: 'PT' } })], { indentFirstLine: { magnitude: 36, unit: 'PT' }, alignment: 'JUSTIFIED' }),
];
const doc = { tabs: [{ tabProperties: { tabId: 't1', title: 'Пролог' } }, { tabProperties: { tabId: 't2', title: 'Глава 1' }, documentTab: { body: { content }, namedStyles: { styles: [{ namedStyleType: 'NORMAL_TEXT', textStyle: { weightedFontFamily: { fontFamily: 'Times New Roman' }, fontSize: { magnitude: 12, unit: 'PT' } }, paragraphStyle: { lineSpacing: 115 } }] } }, childTabs: [{ tabProperties: { tabId: 't3', title: 'Заметки' } }] }] };

test('редактор: вкладка → абзацы со стилями Документа', () => {
  assert.equal(findTab(doc, 'Глава 1').tabProperties.tabId, 't2');
  assert.equal(findTab(doc, 't3').tabProperties.title, 'Заметки');
  const b = contentToBlocks(content);
  assert.deepEqual(b[0].st, { n: 'HEADING_1', a: 'CENTER' });
  assert.deepEqual(b[1].st, { a: 'JUSTIFIED', fi: 36 });
  assert.deepEqual(b[1].runs[1], { t: 'вернулся', b: false, i: true, u: true, s: false });
  assert.deepEqual(b[2].runs[0], { t: 'Снег.', b: false, i: false, u: false, s: true, z: 14 });
  assert.equal(blocksText(b), 'Глава 1\nОн вернулся.\nСнег.');
  assert.equal(contentEnd(content), 28);
  assert.deepEqual(textStats(b), { chars: 24, words: 5 });
  assert.equal(namedStylesOf(findTab(doc, 't2')).NORMAL_TEXT.run.f, 'Times New Roman');
});

test('редактор: сохранение — текст, оформление кусков и стили абзацев', () => {
  const b = contentToBlocks(content);
  const r = saveRequests(b, 't2', 28);
  assert.deepEqual(r[0], { deleteContentRange: { range: { startIndex: 1, endIndex: 27, tabId: 't2' } } });
  assert.equal(r[1].insertText.text, 'Глава 1\nОн вернулся.\nСнег.');
  const para = r.filter((x) => x.updateParagraphStyle).map((x) => [x.updateParagraphStyle.range.startIndex, x.updateParagraphStyle.range.endIndex, x.updateParagraphStyle.paragraphStyle.namedStyleType, x.updateParagraphStyle.paragraphStyle.alignment]);
  // заголовок 1..9, два одинаковых абзаца — одним запросом 9..27
  assert.deepEqual(para, [[1, 9, 'HEADING_1', 'CENTER'], [9, 27, 'NORMAL_TEXT', 'JUSTIFIED']]);
  const runs = r.filter((x) => x.updateTextStyle && x.updateTextStyle.fields !== 'bold,italic,underline,strikethrough,fontSize,weightedFontFamily,foregroundColor');
  assert.deepEqual(runs.map((x) => [x.updateTextStyle.range.startIndex, x.updateTextStyle.range.endIndex, x.updateTextStyle.fields]), [[1, 8, 'bold'], [12, 20, 'italic,underline'], [22, 27, 'strikethrough,fontSize']]);
  assert.equal(saveRequests([{ st: {}, runs: [{ t: 'Текст', b: false, i: false, u: false, s: false }] }], 't1', 2)[0].insertText.text, 'Текст');
});

test('цвет текста: из Документа и обратно', async () => {
  const { contentToBlocks, saveRequests, colorOf } = await import('../writer/js/docedit.js');
  const fc = { color: { rgbColor: { red: 11 / 255, green: 107 / 255, blue: 79 / 255 } } };
  assert.equal(colorOf(fc), '#0b6b4f');
  assert.equal(colorOf({ color: { rgbColor: {} } }), ''); // чёрный — без цвета
  const bl = contentToBlocks([{ paragraph: { elements: [{ textRun: { content: 'пометка', textStyle: { foregroundColor: fc } } }, { textRun: { content: ' дальше\n', textStyle: {} } }] } }]);
  assert.deepEqual(bl[0].runs.map((r) => r.c || ''), ['#0b6b4f', '']);
  const rq = saveRequests(bl, 't', 2).find((r) => r.updateTextStyle?.fields === 'foregroundColor');
  assert.deepEqual([rq.updateTextStyle.range.startIndex, rq.updateTextStyle.range.endIndex], [1, 8]);
  assert.equal(Math.round(rq.updateTextStyle.textStyle.foregroundColor.color.rgbColor.green * 255), 107);
});

test('названия глав единообразные: без точек и капса, подзаголовок второй строкой', async () => {
  const { normTitle } = await import('../writer/js/docedit.js');
  assert.equal(normTitle('ГЛАВА 11.'), 'Глава 11');
  assert.equal(normTitle('Глава 3.'), 'Глава 3');
  assert.equal(normTitle('ПРОЛОГ'), 'Пролог');
  assert.equal(normTitle('Глава 1. «С папой мне ничего не страшно»'), 'Глава 1\n«С папой мне ничего не страшно»');
  assert.equal(normTitle('Глава пятая. Утро.'), 'Глава пятая\nУтро');
  assert.equal(normTitle('Эпилог'), 'Эпилог');
});

test('названия глав в Документе — к одному виду, остальное не трогаем', async () => {
  const { titleRequests } = await import('../writer/js/docedit.js');
  const p = (text, s, e, ts = {}, ps = {}) => ({ startIndex: s, endIndex: e, paragraph: { paragraphStyle: ps, elements: [{ textRun: { content: text, textStyle: ts } }] } });
  const tab = (title, id, content) => ({ tabProperties: { title, tabId: id }, documentTab: { body: { content } } });
  const doc = { tabs: [
    tab('Пролог', 't0', [p('ПРОЛОГ.\n', 1, 9, { bold: true, fontSize: { magnitude: 20, unit: 'PT' } }), p('Текст\n', 9, 15)]),
    tab('Глава 1', 't1', [p('Глава 1\n', 1, 9, { bold: true, fontSize: { magnitude: 14, unit: 'PT' } }, { namedStyleType: 'HEADING_1', alignment: 'CENTER', spaceBelow: { magnitude: 18, unit: 'PT' } }), p('Текст\n', 9, 15)]), // уже как надо
    tab('Глава 2', 't2', [p('Утро было тихим.\n', 1, 18)]), // названия нет — ставим сверху
    tab('Промт', 't3', [p('Глава 9\n', 1, 9)]), // не глава книги
  ] };
  const r = titleRequests(doc);
  const t0 = r.filter((x) => JSON.stringify(x).includes('"t0"')), t2 = r.filter((x) => JSON.stringify(x).includes('"t2"'));
  assert.equal(r.filter((x) => JSON.stringify(x).includes('"t1"') || JSON.stringify(x).includes('"t3"')).length, 0);
  const of = (list, key) => list.find((x) => x[key])[key];
  assert.deepEqual(of(t0, 'deleteContentRange').range, { startIndex: 1, endIndex: 8, tabId: 't0' }); // текст «ПРОЛОГ.» без перевода строки
  assert.equal(of(t0, 'insertText').text, 'Пролог');
  assert.deepEqual(of(t0, 'updateTextStyle').range, { startIndex: 1, endIndex: 7, tabId: 't0' });
  assert.equal(of(t0, 'updateTextStyle').textStyle.fontSize.magnitude, 14);
  const ins = t2.find((x) => x.insertText);
  assert.equal(ins.insertText.text, 'Глава 2\n'); // глава без названия — название сверху
  assert.equal(t2.find((x) => x.updateParagraphStyle?.paragraphStyle.namedStyleType).updateParagraphStyle.paragraphStyle.spaceBelow.magnitude, 18);
});

test('название и текст — всегда на одном расстоянии: пустые строки между ними убираются', async () => {
  const { titleRequests } = await import('../writer/js/docedit.js');
  const p = (text, s, e) => ({ startIndex: s, endIndex: e, paragraph: { paragraphStyle: {}, elements: [{ textRun: { content: text, textStyle: {} } }] } });
  const doc = { tabs: [{ tabProperties: { title: 'Глава 3', tabId: 'g' }, documentTab: { body: { content: [{ endIndex: 1, sectionBreak: {} }, p('\n', 1, 2), p('Глава 3.\n', 2, 11), p('\n', 11, 12), p('\n', 12, 13), p('Текст\n', 13, 19)] } } }] };
  const r = titleRequests(doc);
  assert.deepEqual(r[0].deleteContentRange.range, { startIndex: 11, endIndex: 13, tabId: 'g' }); // две пустые строки после названия
  assert.deepEqual(r[1].updateParagraphStyle.range, { startIndex: 11, endIndex: 12, tabId: 'g' }); // у текста — без отступа сверху
  assert.deepEqual(r[2].deleteContentRange.range, { startIndex: 1, endIndex: 2, tabId: 'g' }); // пустая строка перед названием
  assert.equal(r[4].insertText.text, 'Глава 3'); assert.equal(r[4].insertText.location.index, 1);
});

test('вставка: абзацы через пустую строку — без пустых строк, обычный текст не трогаем', async () => {
  const { pasteText } = await import('../writer/js/docedit.js');
  assert.equal(pasteText('Раз.\n\nДва.\r\n\r\nТри.'), 'Раз.\nДва.\nТри.');
  assert.equal(pasteText('Раз.\n \nДва.'), 'Раз.\nДва.');
  assert.equal(pasteText('Раз.\nДва.\nТри.\n\n***\nЧетыре.'), 'Раз.\nДва.\nТри.\n\n***\nЧетыре.');
  assert.equal(pasteText('Просто слово'), 'Просто слово');
});
test('глава через строку: пустые абзацы между абзацами убираются, одиночные у сцен остаются', async () => {
  const { squeezeBlank } = await import('../writer/js/docedit.js');
  const P = (t) => ({ st: {}, runs: t ? [{ t }] : [] });
  const r = squeezeBlank([P('Глава 1'), P(''), P('А'), P(''), P('Б'), P(''), P(' '), P('В'), P(''), P('Г')]);
  assert.equal(r.n, 5);
  assert.deepEqual(r.blocks.map((p) => p.runs[0]?.t), ['Глава 1', 'А', 'Б', 'В', 'Г']);
  const ok = [P('А'), P('Б'), P(''), P('***'), P(''), P('В'), P('Г'), P('Д')];
  assert.equal(squeezeBlank(ok).n, 0);
});


import { chapterFormatRequests } from '../writer/js/docedit.js';
test('Форматирование главы возвращает интервалы и заголовок, не заменяя текст', () => {
  let i=1;
  const lines=['Глава 19\n','\n','Первый\n','\n','Второй\n','\n','Третий\n','\n','Четвёртый\n','\n','Пятый\n'];
  const content=lines.map(s=>{const e=P(i,i+s.length,[R(s)],{namedStyleType:'NORMAL_TEXT'});i+=s.length;return e;});
  const doc={tabs:[{tabProperties:{tabId:'19',title:'Глава 19'},documentTab:{body:{content}}}]};
  const req=chapterFormatRequests(doc);
  assert.equal(req.filter(x=>x.deleteContentRange).length,5);
  assert.ok(req.some(x=>x.updateParagraphStyle?.paragraphStyle?.spaceBelow?.magnitude===12));
  assert.ok(req.some(x=>x.updateParagraphStyle?.paragraphStyle?.alignment==='CENTER'));
  assert.ok(req.some(x=>x.updateTextStyle?.textStyle?.fontSize?.magnitude===14));
  assert.equal(req.some(x=>x.insertText),false);
  assert.ok(req.filter(x=>x.deleteContentRange).every(x=>x.deleteContentRange.range.endIndex-x.deleteContentRange.range.startIndex===1));
});
