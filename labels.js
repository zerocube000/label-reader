/* Shared CSV reader and package-label comparison. No framework or build step. */
const Labels = (() => {
  function csv(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === ',' && !quoted) { row.push(cell); cell = ''; }
      else if (/[\r\n]/.test(ch) && !quoted) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (quoted) throw Error('CSV 引號不完整');
    if (row.length || cell.length) { row.push(cell); rows.push(row); }
    const headers = rows.shift() || [];
    return rows.filter(r => r.some(c => c.trim())).map(r => Object.fromEntries(headers.map((key,i) => [key,(r[i] || '').trim()])));
  }
  function clean(s) {
    return String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'').trim();
  }
  function pattern(word) {
    const parts = [...word.trim().normalize('NFKC')];
    const esc = s => s.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
    let p = '';
    for (const [i,ch] of parts.entries()) {
      if (i && /\p{Script=Han}/u.test(ch) && /\p{Script=Han}/u.test(parts[i-1])) p += '\\s*';
      p += /\s/.test(ch) ? '\\s+' : esc(ch);
    }
    if (/^[a-z0-9]/i.test(word)) p = '(?<![a-z0-9])' + p;
    if (/[a-z0-9]$/i.test(word)) p += '(?![a-z0-9])';
    return new RegExp(p,'giu');
  }
  function ranges(s, words) {
    const hits = [];
    for (const w of new Set(words.filter(Boolean))) {
      for (const m of s.matchAll(pattern(w))) hits.push([m.index,m.index+m[0].length]);
    }
    hits.sort((a,b) => a[0]-b[0] || b[1]-a[1]);
    const merged = [];
    for (const [a,b] of hits) {
      const last = merged.at(-1);
      if (last && a < last[1]) last[1] = Math.max(last[1],b);
      else merged.push([a,b]);
    }
    return merged;
  }
  function ingredients(raw) {
    const start = /(?:成分|內容物|配料|ingredients)\s*[:：]/i.exec(raw);
    const text = start ? raw.slice(start.index + start[0].length) : raw;
    const body = text.split(/過敏原|過敏資訊|本(?:產|商)品(?:含|可能|亦|生產)|本產線|本廠|營養標示|allergens?\s*:|may contain|\bcontains\s*:/i)[0];
    return [...new Set(body.split(/[、，,；;。()（）【】\[\]：:\n]+/u).map(s=>s.trim()).filter(Boolean))];
  }
  function compare(a,b) {
    const left = new Map(ingredients(a).map(s=>[clean(s),s]));
    const right = new Map(ingredients(b).map(s=>[clean(s),s]));
    return [
      [...left].filter(([k])=>right.has(k)).map(x=>x[1]),
      [...left].filter(([k])=>!right.has(k)).map(x=>x[1]),
      [...right].filter(([k])=>!left.has(k)).map(x=>x[1])
    ];
  }
  return {csv,clean,pattern,ranges,ingredients,compare};
})();
if (typeof module !== 'undefined') module.exports = Labels;
