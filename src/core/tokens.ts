/** Turns what someone typed or said into comparable tokens. Numbers and dates become values, never text. */
export type Tok =
  | { k: 'w'; t: string }
  | { k: 'n'; v: number; ord: boolean; word?: string }
  | { k: 'd'; y: number | null; m: number; d: number }
  | { k: 's' }                       // separator: comma, new line, semicolon
  | { k: 'x'; t: string };           // something number-like that cannot be read safely

export const STOP = new Set('a an the of to in on at is are was were be been being am it its that this these those and or as i me my we you your he she his her him they their them do does did for with by which who whom what when there then also if into onto im ive id thats theyre were hes shes'.split(' '));
export const SOFT = new Set('our from have has had can will would should must may could because so all just us people some really very'.split(' '));
export const FILLER = new Set('think believe guess maybe probably perhaps um uh er erm hmm ah oh well okay ok yes yeah yep called answer answers sir maam madam officer please thank thanks sure pretty certain remember correctly recall say said name named names like know actually definitely course right wait let lets see think'.split(' '));
export const NEG = new Set('not no never none nobody noone nothing neither nor without except but cannot isnt opposite instead rather anything'.split(' '));

const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60, seventieth: 70, eightieth: 80, ninetieth: 90, hundredth: 100 };
export const NUMBER_WORDS = [...Object.keys(ONES), ...Object.keys(TENS), ...Object.keys(ORD), 'hundred', 'thousand'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = (w: string) => { const i = MONTHS.findIndex(m => m === w || (w.length >= 3 && m.slice(0, 3) === w) || (w === 'sept' && m === 'september')); return i + 1; };

/** Damerau-Levenshtein (adjacent swaps count once). */
export function editDistance(a: string, b: string): number {
  const n = a.length, m = b.length; let p2: number[] = [], p = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const c = [i];
    for (let j = 1; j <= m; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
    }
    p2 = p; p = c;
  }
  return p[m];
}

const KNOWN_SLIPS: Record<string, string> = { fourty: 'forty', fourtieth: 'fortieth', ninty: 'ninety', nineth: 'ninth', twelth: 'twelfth', twelveth: 'twelfth', fiveteen: 'fifteen', eightteen: 'eighteen', ninteen: 'nineteen', hundered: 'hundred', hunderd: 'hundred', therteen: 'thirteen', thriteen: 'thirteen', fourtheen: 'fourteen', forteen: 'fourteen', forteenth: 'fourteenth', fourtenth: 'fourteenth' };
/** Reads a misspelled number word only when a single number word is clearly the nearest. */
function numberWord(w: string, isWord: (w: string) => boolean): { word?: string; murky?: boolean } {
  if (w in ONES || w in TENS || w in ORD || w === 'hundred' || w === 'thousand') return { word: w };
  if (KNOWN_SLIPS[w]) return { word: KNOWN_SLIPS[w] };
  if (w.length < 4 || isWord(w)) return {};
  const near = NUMBER_WORDS.map(n => [editDistance(w, n), n] as const).sort((a, b) => a[0] - b[0]);
  if (near[0][0] !== 1) return {};
  // Sixteen/sixty, fourteen/forty: never guess between the pair.
  const pair = (x: string) => /(teen|ty|teenth|tieth)$/.test(x), rival = near.filter(n => n[0] <= 2 && n[1] !== near[0][1]);
  return near[1][0] >= 3 || (near[1][0] === 2 && !pair(near[0][1]) && !rival.some(n => pair(n[1]))) ? { word: near[0][1] } : { murky: true };
}

const LETTERS = [['u', 's', 's', 'r'], ['u', 's', 'a'], ['u', 's'], ['d', 'c'], ['j', 'd'], ['m', 'l', 'k'], ['f', 'd', 'r'], ['i', 'c'], ['c', 'i', 'a'], ['e', 'p', 'a']];

export function tokenize(raw: string, isWord: (w: string) => boolean = () => false): Tok[] {
  let s = raw.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[\u2018\u2019\u02bb\u02bc`´]/g, "'").replace(/[\u201c\u201d"]/g, ' ').replace(/&/g, ' and ');
  // Hedges that would otherwise look like a negation.
  s = s.replace(/\b(?:i'?m|i am) not (?:really |totally |completely |100% )?(?:sure|certain)(?: but)?/g, ' ').replace(/\bif i'?m not (?:mistaken|wrong)\b/g, ' ').replace(/\bnot sure\b(?: but)?/g, ' ');
  s = s.replace(/\bcan'?t\b|\bcannot\b/g, 'can not').replace(/\bwon'?t\b/g, 'will not').replace(/\b(is|are|was|were|do|does|did|has|have|had|should|would|could|must)n'?t\b/g, '$1 not');
  s = s.replace(/\b(?:[a-z]\.){2,}[a-z]?/g, m => m.replace(/\./g, '') + ' ').replace(/'s\b/g, 's').replace(/s'(?=\W|$)/g, 's').replace(/'/g, '');
  s = s.replace(/\bunited states(?: of america)?\b|\busa\b|\bu s a\b|\bunited stats\b/g, ' us ').replace(/\bno[ -]one\b/g, ' noone ');
  s = s.replace(/\bw\.?\s*w\.?\s*(iii|ii|i|1|2|3|one|two|three)\b/g, 'world war $1').replace(/\bworld wars?\b/g, ' worldwar ')
    .replace(/\bworldwar\s+(iii|ii|i|too|to)\b/g, (_, r) => 'worldwar ' + ({ i: '1', ii: '2', iii: '3', too: '2', to: '2' } as Record<string, string>)[r]);
  s = s.replace(/\b9\/11\b|\bnine[ -]eleven\b/g, ' september 11 ');
  // "Unied States", "United Sates": two misspelled words that can only be one country.
  s = s.replace(/\b(u\w{3,7})\s+(s\w{3,7})\b/g, (m, a, b) => editDistance(a, 'united') + editDistance(b, 'states') <= 2 ? ' us ' : m);
  const out: Tok[] = [];
  // Whole numeric dates first.
  s = s.replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, (_, y, m, d) => ` \u0001${y}/${+m}/${+d}\u0001 `)
    .replace(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g, (_, m, d, y) => ` \u0001${y}/${+m}/${+d}\u0001 `);
  const parts = s.match(/\u0001[^\u0001]+\u0001|[\n,;]|\$|%|-?\d[\d,.]*\d(?:[a-z]+)?|-?\d(?:[a-z]+)?|[a-z]+|[+*=<>~/]/g) ?? [];
  type P = { w: string } | { n: number; ord: boolean; dig: boolean } | Tok;
  const mid: P[] = [];
  for (let i = 0; i < parts.length; i++) {
    let p = parts[i];
    if (p[0] === '\u0001') { const [y, m, d] = p.slice(1, -1).split('/').map(Number); mid.push(m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { k: 'd', y, m, d } : { k: 'x', t: p }); continue; }
    if (p === '/' && /\d$/.test(parts[i - 1] ?? '') && /^\d/.test(parts[i + 1] ?? '')) { mid.push({ k: 'x', t: p }); continue; }
    if (p === '\n' || p === ',' || p === ';' || p === '/') { mid.push({ k: 's' }); continue; }
    if (p === '%' || p === '$') { mid.push({ w: p === '%' ? 'percent' : 'dollars' }); continue; }
    if (/^[+*=<>~]$/.test(p)) { mid.push({ k: 'x', t: p }); continue; }
    if (/^-?\d/.test(p)) {
      const m = p.match(/^(-?)(\d[\d,.]*?)([.,]?)(st|nd|rd|th|s)?$/);
      const num = m?.[2];
      // A leading minus is only a sign at the start or after a space; "twenty-7" style hyphens never reach here.
      if (!m || !num || (m[1] && i === 0) || !(/^\d+$/.test(num) || /^\d{1,3}(,\d{3})+$/.test(num)) || (/^0\d/.test(num))) { mid.push({ k: 'x', t: p }); continue; }
      const v = Number(num.replace(/,/g, '')), ord = !!m[4] && m[4] !== 's';
      if (m[4] === 's') { mid.push({ k: 'x', t: p }); continue; }
      mid.push({ n: v, ord, dig: true }); if (m[3] === ',') mid.push({ k: 's' });
      continue;
    }
    // Spelled-out letters: "d c", "u s s r".
    const run = LETTERS.find(l => l.every((c, j) => parts[i + j] === c));
    if (run) { const w = run.join(''); mid.push({ w: w === 'usa' ? 'us' : w }); i += run.length - 1; continue; }
    mid.push({ w: p });
  }
  // Number words, with "seventeen seventy-six", "four thirty-five" and "one hundred and five".
  for (let i = 0; i < mid.length;) {
    const at = (j: number) => { const x = mid[j]; return x && 'w' in x ? numberWord(x.w, isWord) : {}; };
    const cur = mid[i];
    if ('k' in cur) { out.push(cur); i++; continue; }
    if ('n' in cur) {
      if (cur.dig && !cur.ord && mid[i + 1] && 'w' in mid[i + 1]) {
        const w = (mid[i + 1] as { w: string }).w;
        if (w === 'hundred' || w === 'thousand') { out.push({ k: 'n', v: cur.n * (w === 'hundred' ? 100 : 1000), ord: false }); i += 2; continue; }
      }
      out.push({ k: 'n', v: cur.n, ord: cur.ord }); i++; continue;
    }
    const nw = at(i);
    if (nw.murky) { out.push({ k: 'x', t: cur.w }); i++; continue; }
    if (cur.w === 'a' && at(i + 1).word === 'hundred') { i++; continue; }
    if (!nw.word) { out.push({ k: 'w', t: cur.w }); i++; continue; }
    const words: string[] = []; let j = i;
    for (; j < mid.length; j++) {
      const w = at(j).word;
      if (w) { words.push(w); if (w in ORD) { j++; break; } continue; }
      const x = mid[j];
      if (x && 'w' in x && x.w === 'and' && words.at(-1) === 'hundred' && at(j + 1).word) continue;
      break;
    }
    for (const n of readWords(words)) out.push(n);
    i = j;
  }
  // "July 4, 1776", "4th of July 1776", "the fourth of July seventeen seventy-six".
  const res: Tok[] = [];
  for (let i = 0; i < out.length; i++) {
    const t = out[i], nx = (j: number) => { let c = i, left = j; while (left > 0 && ++c < out.length) { const o = out[c]; if (o.k === 's' || (o.k === 'w' && STOP.has(o.t))) continue; left--; } return c; };
    const day = (x?: Tok) => x?.k === 'n' && x.v >= 1 && x.v <= 31 ? x.v : 0, year = (x?: Tok) => x?.k === 'n' && !x.ord && x.v >= 1000 && x.v <= 2100 ? x.v : 0;
    const mon = (x?: Tok) => x?.k === 'w' ? monthOf(x.t, isWord) : 0;
    const a = nx(1), b = nx(2);
    if (mon(t) && day(out[a])) { const y = year(out[b]); res.push({ k: 'd', y: y || null, m: mon(t), d: day(out[a]) }); i = y ? b : a; continue; }
    if (day(t) && mon(out[a])) { const y = year(out[b]); res.push({ k: 'd', y: y || null, m: mon(out[a]), d: day(t) }); i = y ? b : a; continue; }
    res.push(t);
  }
  return res;
}
/** Months may be misspelled, but June and July must never be confused. */
function monthOf(w: string, isWord: (w: string) => boolean): number {
  const m = MONTH(w); if (m || w.length < 4 || isWord(w)) return m;
  const near = MONTHS.map((x, i) => [editDistance(w, x), i + 1] as const).sort((a, b) => a[0] - b[0]);
  return near[0][0] === 1 && near[1][0] > 1 ? near[0][1] : 0;
}

function readWords(ws: string[]): Tok[] {
  const out: Tok[] = []; let i = 0;
  const small = (): { v: number; ord: boolean; w: string } | null => {
    const w = ws[i]; if (!w) return null;
    if (w in TENS) { i++; const n = ws[i]; if (n && ONES[n] >= 1 && ONES[n] <= 9) { i++; return { v: TENS[w] + ONES[n], ord: false, w }; } if (n && ORD[n] >= 1 && ORD[n] <= 9) { i++; return { v: TENS[w] + ORD[n], ord: true, w }; } return { v: TENS[w], ord: false, w }; }
    if (w in ONES) { i++; return { v: ONES[w], ord: false, w }; }
    if (w in ORD) { i++; return { v: ORD[w], ord: true, w }; }
    return null;
  };
  while (i < ws.length) {
    if (ws[i] === 'hundred') { i++; const r = small(); out.push({ k: 'n', v: 100 + (r?.v ?? 0), ord: !!r?.ord }); continue; }
    if (ws[i] === 'thousand') { i++; out.push({ k: 'n', v: 1000, ord: false }); continue; }
    const a = small(); if (!a) { i++; continue; }
    let v = a.v, ord = a.ord;
    if (!ord && ws[i] === 'thousand') { i++; v *= 1000; if (ws[i + 1] === 'hundred') { const h = small()!; i++; v += h.v * 100; } const r = i < ws.length ? small() : null; if (r) { v += r.v; ord = r.ord; } }
    else if (!ord && ws[i] === 'hundred') { i++; v *= 100; const r = i < ws.length && ws[i] !== 'hundred' ? small() : null; if (r) { v += r.v; ord = r.ord; } }
    else if (!ord && i < ws.length) {
      // Paired speech: "nineteen twenty", "four thirty-five".
      const save = i, r = small();
      if (r && !r.ord && r.v >= 10 && r.v <= 99 && ((v >= 10 && v <= 20) || (v >= 1 && v <= 9)) && !(i < ws.length && ['hundred', 'thousand'].includes(ws[i]))) v = v * 100 + r.v;
      else i = save;
    }
    out.push({ k: 'n', v, ord, ...(v === 1 && !ord ? { word: 'one' } : {}) });
  }
  return out;
}
