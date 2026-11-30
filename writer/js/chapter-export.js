// Независимый резервный канал Drive. Экспорт текста не содержит tabId или стилей.
// Принимаем только единственное совпадение заголовка, начала и объёма из последней синхронизации.
export function chapterFromExport(raw, tab) {
  const norm = s => String(s || '').trim().replace(/\s+/g, ' ');
  const count = s => s.replace(/[\r\n\u000b\u000c\u2028\u2029]/g, '').length;
  const lines = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const title = norm(tab?.title), lead = norm(tab?.lead), expected = tab?.chars;
  if (!title || !lead || !Number.isSafeInteger(expected) || expected <= title.length) return null;
  const matches = [];
  for (let i=0; i<lines.length; i++) {
    if (norm(lines[i]) !== title) continue;
    let next=i+1; while(next<lines.length && !norm(lines[next])) next++;
    if (!norm(lines[next]).startsWith(lead)) continue;
    let n=0;
    for (let j=i; j<lines.length; j++) {
      n += count(lines[j]);
      if(n>expected) break;
      if(n===expected) {
        if (j===lines.length-1 || !norm(lines[j+1]) || /^\s*(?:глава\s+\d+|эпилог|от автора)\s*$/i.test(lines[j+1])) matches.push(lines.slice(i,j+1).join('\n'));
        break;
      }
    }
  }
  return matches.length===1 ? matches[0] : null;
}
