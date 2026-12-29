import type { CivicsData, Question, Residence } from './types';
import { FILLER, NEG, SOFT, STOP, editDistance, tokenize, type Tok } from './tokens';
import { homophone, inflected, misspelling } from './fuzzy';
import { officialPatterns, parsePattern, type Pattern, type Slot } from './pattern';
import { nameTokens } from './names';
import { resolve } from './officials';

export type Verdict = 'right' | 'wrong' | 'unclear';
export interface Hit { key: string; label: string; official: boolean; spelling?: { typed: string; correct: string }[] }
export interface Result { verdict: Verdict; hits: Hit[]; needs: number; got: number; reason: string }
interface Item { key: string; label: string; official: boolean }
interface Compiled { items: Map<string, Item>; good: Pattern[]; wrong: Pattern[]; harmless: Set<string>; own: Set<string>; numbers: Set<string>; dates: Set<string>; loose: boolean; needs: number; type: Question['type'] }

let dict = new Set<string>(), neighbours = new Map<string, boolean>();
const lookalikes: { group: string; src: string }[] = [];
/** Load the common-word list and the lookalikes once at start-up. */
export function loadLanguage(words: string, looks: string) {
  dict = new Set(words.split('\n')); neighbours = new Map(); lookalikes.length = 0; let group = '';
  for (const l of looks.split('\n')) {
    const t = l.trim(); if (!t || t.startsWith('#')) continue;
    if (t[0] === '[') group = t.slice(1, -1); else for (const src of t.split(' ; ')) lookalikes.push({ group, src: src.trim() });
  }
}
export const isWord = (w: string) => dict.has(w);
/** Left-over words that can flip an otherwise correct answer. */
const TURN = new Set('another other different opposite anti against former fake wrong false less fewer lose lost bad unfair unequal half almost before'.split(' '));
const TITLES = 'governor senator congressman congresswoman congressperson representative president justice chief speaker mister mr mrs ms miss dr doctor jr sr ii iii iv junior senior honorable delegate commissioner resident rep sen gov house usa current currently now new'.split(' ');
const DIMINUTIVES = ['michael mike', 'james jim jimmy', 'daniel dan danny', 'gregory greg', 'robert bob rob bobby', 'william bill will billy', 'richard rick dick', 'joseph joe', 'thomas tom', 'charles chuck charlie', 'edward ed ted', 'anthony tony', 'steven stephen steve', 'elizabeth liz beth', 'katherine catherine kathy cathy kate katie', 'christopher chris', 'nicholas nick', 'andrew andy drew', 'benjamin ben', 'samuel sam', 'matthew matt', 'timothy tim', 'ronald ron', 'donald don', 'kenneth ken', 'lawrence larry', 'patrick pat', 'raphael rafael ralph', 'jonathan jon', 'joshua josh', 'jacob jake', 'alexander alex', 'gerald jerry', 'debra debbie deborah', 'susan sue', 'margaret maggie', 'philip phil', 'jeffrey jeff', 'peter pete', 'raymond ray', 'frederick fred', 'albert al', 'vincent vince', 'david dave'].map(g => g.split(' '));

/** Every word that belongs to some known answer: rivals for a misspelling. */
let lexCache: { data: CivicsData; base: Set<string>; people: Set<string> } | undefined;
function lexicon(data: CivicsData) {
  if (lexCache?.data === data) return lexCache;
  const base = new Set<string>(), people = new Set<string>();
  const add = (p: Pattern) => p.slots.filter(s => !s.optional).forEach(s => s.alts.forEach(a => a.forEach(t => { if (t.k === 'w' && t.t.length > 2) base.add(t.t); })));
  for (const q of data.questions) for (const a of q.answers) officialPatterns(a.text, '').forEach(add);
  lookalikes.forEach(l => add(parsePattern(l.src, '')));
  for (const p of data.places) nameTokens(p.capital ?? '').forEach(t => { if (t.length > 2) base.add(t); });
  for (const s of Object.values(data.seats)) for (const t of s.terms) nameTokens(t.person.last).forEach(x => { if (x.length > 2) people.add(x); });
  base.delete('george'); // a first name, and one letter away from Georgia
  return lexCache = { data, base, people };
}

let peopleCache: { data: CivicsData; list: { last: string; p: Pattern }[] } | undefined;
function everyone(data: CivicsData) {
  if (peopleCache?.data !== data) peopleCache = { data, list: Object.entries(data.seats).flatMap(([k, s]) => s.terms.map(t => {
    const l = nameTokens(t.person.last); return { last: l.at(-1)!, p: parsePattern(`${nameTokens(t.person.first).map(g => g + '?').join(' ')} ${l.join(' ')}`, k, false) };
  })) };
  return peopleCache.list;
}
function compile(q: Question, data: CivicsData, r: Residence, today: string): Compiled {
  const x = data.extras[q.id] ?? {}, items = new Map<string, Item>(), good: Pattern[] = [], wrong: Pattern[] = [];
  const harmless = new Set<string>();
  for (const t of tokenize(`${q.text} ${x.ctx ?? ''}`, () => true)) if (t.k === 'w') harmless.add(t.t);
  const numbers = new Set<string>(tokenize(`${q.text} ${x.ctx ?? ''}`, () => true).flatMap(t => t.k === 'n' && t.word !== 'one' ? [`${t.v}${t.ord}`] : []));
  const dates = new Set<string>(tokenize(`${q.text} ${x.ctx ?? ''}`, () => true).flatMap(t => t.k === 'd' ? [`${t.m}/${t.d}`] : []));
  let needs = q.needs;
  if (q.office) {
    const res = resolve(q, data, r, today); needs = 1;
    TITLES.forEach(t => harmless.add(t));
    if (q.office !== 'vicePresident') harmless.delete('vice'); else harmless.add('vice');
    if (q.office === 'capital') {
      for (const a of res.answers) { items.set(a.text, { key: a.text, label: a.text, official: false }); good.push(parsePattern(nameTokens(a.text).join(' '), a.text)); }
      if (r.state === 'MN') good.push(parsePattern('st paul', 'Saint Paul'));
      if (r.state === 'GU') good.push(parsePattern('agana', 'Hagåtña'));
      for (const p of data.places) if (p.capital && !res.answers.some(a => a.text === p.capital)) wrong.push(parsePattern(nameTokens(p.capital).join(' '), p.capital, false));
      nameTokens(data.places.find(p => p.code === r.state)?.name ?? '').forEach(t => { if (!nameTokens(res.answers[0]?.text ?? '').includes(t)) harmless.add(t); });
    }
    const lasts = new Set<string>();
    for (const a of res.answers) if (a.person) {
      const p = a.person, last = nameTokens(p.last), key = a.text;
      items.set(key, { key, label: a.text, official: a.official }); lasts.add(last.at(-1)!);
      const given = new Set([p.full, p.first, p.nick ?? '', p.middle ?? '', ...(a.uscis ?? []).map(u => u.replace(/\(.*\)/, ''))].flatMap(nameTokens).filter(t => !last.includes(t)));
      for (const g of [...given]) for (const d of DIMINUTIVES) if (d.includes(g)) d.forEach(n => given.add(n));
      if (p.nick) given.add(nameTokens(p.nick).join('')); [...given].forEach(g => { if (g.length > 1) given.add(g[0]); });
      const g = [...given].join('|'), pre = g ? Array(4).fill(`${g}?`).join(' ') + ' ' : '';
      good.push(parsePattern(pre + last.join(' '), key));
      if (g) good.push(parsePattern(`${last.join(' ')} ${pre}`, key));
      // "Van Duyne", "De La Cruz", "González-Colón": the main part alone is still that person.
      if (last.length > 1) good.push(parsePattern(pre + (p.last.includes('-') ? last[0] : last.map((l, i) => i < last.length - 1 ? l + '?' : l).join(' ')), key));
    }
    // Some people go by a shorter surname than the legal one on file: the printed full name must always work.
    for (const a of res.answers) if (a.person) {
      const f = nameTokens(a.person.full), l = f.at(-1)!;
      if (l !== nameTokens(a.person.last).at(-1)) { lasts.add(l); good.push(parsePattern([...f.slice(0, -1).map(x => x + '?'), l].join(' '), a.text)); }
    }
    if (res.none) {
      items.set('none', { key: 'none', label: res.none.text, official: true });
      const pn = nameTokens(data.places.find(p => p.code === r.state)!.name).join('|'), here = `there?|dc?|district?|columbia?|${pn}?|territory?|we?`.replace(/\?/g, '') + '?';
      const no = 'not|no|without|zero|none', have = 'have?|has?|any?|got?'.replace(/\?/g, '') + '?';
      harmless.add('territory'); harmless.add('dc'); pn.split('|').forEach(t => harmless.add(t)); harmless.add('district');
      const W: Record<string, string[]> = {
        senators: [`${here} ${have} ${no} ${have} us? senators|senator|senate ${here}`, 'none', 'nobody'],
        governor: [`${here} ${have} ${no} ${have} governor`, 'none', 'nobody', `mayor not governor`],
        capital: [`${here} not state not? ${have} capital?`, `${here} ${have} ${no} ${have} capital`, 'none', `${here} is? not state`],
        voting: [`${here} ${have} ${no} ${have} voting? representatives|representative|representation|vote congress?`, `${here} ${have} nonvoting|non_voting delegate|representative|commissioner|member`, 'none', 'nobody'],
      };
      W[res.none.what].forEach(s => good.push(parsePattern(s, 'none')));
      if (res.none.what === 'capital') wrong.push(parsePattern('washington', 'w', false));
    }
    if (q.office !== 'capital') {
      for (const o of everyone(data)) if (!lasts.has(o.last)) wrong.push(o.p);
      for (const l of lookalikes) if (l.group === 'people') { const p = parsePattern(l.src, l.src, false), w = p.slots.filter(s => !s.optional).at(-1)?.alts[0][0]; if (!(w?.k === 'w' && lasts.has(w.t))) wrong.push(p); }
    }
  } else {
    const items0 = x.items ?? q.answers.map((a, i) => ({ key: String(i), label: a.text, answers: [i] }));
    if (x.items) needs = x.items.length;
    items0.forEach(i => items.set(i.key, { key: i.key, label: i.label, official: true }));
    q.answers.forEach((a, i) => { if (!x.manual?.includes(i)) good.push(...officialPatterns(a.text, String(i))); });
    for (const [k, list] of Object.entries(x.accept ?? {})) for (const s of list) good.push(parsePattern(s, k));
    for (const s of x.wrong ?? []) wrong.push(parsePattern(s, s, false));
    const c: Compiled = { items, good, wrong: [], harmless, own: new Set(), numbers, dates, loose: !!x.loose, needs, type: q.type };
    const goodWords = new Set(good.flatMap(p => p.slots.flatMap(s => s.alts.flatMap(a => a.flatMap(t => t.k === 'w' ? [t.t] : [])))));
    for (const l of lookalikes) {
      if (x.loose && ['branches', 'documents', 'holidays'].includes(l.group)) continue;
      const p = parsePattern(l.src, l.src, false), toks = p.slots.filter(s => !s.optional).flatMap(s => s.alts[0]);
      if (toks.every(t => t.k === 'w' ? harmless.has(t.t) : t.k === 'n' && numbers.has(`${t.v}${t.ord}`))) continue;
      if (x.loose && toks.some(t => t.k === 'w' && goodWords.has(t.t))) continue;
      const m = matches(toks, c, data).filter(m => m.p.good && m.from === 0 && m.to === toks.length && !m.skipped.length);
      if (m.length) continue;
      wrong.push(p);
    }
  }
  const own = new Set<string>();
  if (!q.office) for (const p of [...good, ...wrong]) for (const s of p.slots) if (!s.optional || p.good) for (const a of s.alts) for (const t of a) if (t.k === 'w' && t.t.length > 2) own.add(t.t);
  return { items, good, wrong, harmless, own, numbers, dates, loose: !!x.loose, needs, type: q.type };
}

interface Match { p: Pattern; from: number; to: number; used: Set<number>; skipped: number[]; cost: number; spell: { typed: string; correct: string }[] }
let near = false; // set when a word was almost, but not safely, a known one
const fuzzCache = new Map<string, { c: number; near: boolean }>(); let withPeople = false, ownWords = new Set<string>(), ownId = 0, lex: ReturnType<typeof lexicon>;
/** Known answer words this typed word could be a misspelling of, worked out once per word. */
const nearWords = new Map<string, [string, number][]>();
function candidates(t: string): [string, number][] {
  const k = (withPeople ? 'p' : 'b') + t; let h = nearWords.get(k);
  if (!h) {
    h = [];
    for (const set of withPeople ? [lex.base, lex.people] : [lex.base]) for (const r of set) if (Math.abs(r.length - t.length) <= 3) { const d = misspelling(t, r); if (d < Infinity) h.push([r, d]); }
    nearWords.set(k, h);
  }
  return h;
}

function wordCost(t: string, w: string, exact: boolean, siblings: string[]): number {
  if (t === w) return 0;
  if (exact) return Infinity;
  if (isWord(t) && !(t[0] === w[0] || homophone(t, w))) return Infinity;
  const key = `${ownId}${withPeople ? 1 : 0}${t}>${w}>${siblings.length > 1 ? siblings.join() : ''}`, hit = fuzzCache.get(key);
  if (hit) { near ||= hit.near; return hit.c; }
  let c = Infinity; const before = near; near = false;
  if (inflected(t, w)) c = .1;
  else if (homophone(t, w)) c = .4;
  else if (!isWord(t) && !lex.base.has(t) && !ownWords.has(t) && !(withPeople && lex.people.has(t))) {
    const d = misspelling(t, w);
    if (d < Infinity) {
      let best = Infinity;
      for (const [r, x] of candidates(t)) if (r !== w && x < best && !siblings.includes(r) && !inflected(r, w)) best = x;
      if (best > d) for (const r of ownWords) if (r !== w && Math.abs(r.length - t.length) <= 3 && !siblings.includes(r) && !inflected(r, w)) best = Math.min(best, misspelling(t, r));
      if (best < d) near ||= best >= d - .5;
      else if (best === d) near = true;
      else if (d >= 1.75 && closerRealWord(t, w)) near = true;
      else c = d;
    } else if (w.length >= 5 && t.length >= 4 && editDistance(t, w) <= (w.length > 8 ? 4 : 2)) near = true;
  }
  if (fuzzCache.size > 200000) fuzzCache.clear();
  fuzzCache.set(key, { c, near }); near ||= before;
  return c;
}
/** Is some everyday word one letter away, while the answer is two or more away? Then do not guess. */
function closerRealWord(t: string, w: string): boolean {
  const k = `${t}|${w}`, h = neighbours.get(k); if (h !== undefined) return h;
  const abc = 'abcdefghijklmnopqrstuvwxyz'; let found = false;
  const ok = (s: string) => s !== w && s.length > 3 && dict.has(s) && !inflected(s, w);
  outer: for (let i = 0; i <= t.length; i++) {
    if (i < t.length && ok(t.slice(0, i) + t.slice(i + 1))) { found = true; break; }
    if (i < t.length - 1 && ok(t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2))) { found = true; break; }
    for (const c of abc) if (ok(t.slice(0, i) + c + t.slice(i)) || (i < t.length && ok(t.slice(0, i) + c + t.slice(i + 1)))) { found = true; break outer; }
  }
  neighbours.set(k, found); return found;
}
const tokCost = (t: Tok, w: Tok, exact: boolean, sib: string[]): number => {
  if (t.k === 'w' && w.k === 'w') return wordCost(t.t, w.t, exact, sib);
  if (t.k === 'n' && w.k === 'n') return t.v === w.v && t.ord === w.ord ? 0 : Infinity;
  if (t.k === 'd' && w.k === 'd') return t.y === w.y && t.m === w.m && t.d === w.d ? 0 : Infinity;
  return Infinity;
};
const ignorable = (t: Tok, c: Compiled) => t.k === 's' || (t.k === 'w' && (STOP.has(t.t) || SOFT.has(t.t) || FILLER.has(t.t) || c.harmless.has(t.t))) || (t.k === 'n' && (t.word === 'one' || (c.type !== 'number' && c.type !== 'date' && c.numbers.has(`${t.v}${t.ord}`)))) || (t.k === 'd' && (t.y === null || t.y === 2001) && c.dates.has(`${t.m}/${t.d}`));

/** All ways the patterns fit somewhere in the answer. */
function matches(T: Tok[], c: Compiled, data: CivicsData, only?: Pattern[]): Match[] {
  const out: Match[] = [], lx = lexicon(data);
  if (lex !== lx) { lex = lx; fuzzCache.clear(); nearWords.clear(); }
  withPeople = c.type === 'person';
  if (ownWords !== c.own) { ownWords = c.own; ownId++; }
  type Step = { cost: number; used: number[]; skip: number[]; end: number; spell: Match['spell'] };
  const run = (p: Pattern, start: number): Step | null => {
    const S = p.slots, memo = new Map<number, Step | null>(), maxSkip = p.good ? (c.loose ? 3 : 1) : 0;
    const go = (si: number, ti: number, skips: number): Step | null => {
      const k = si * 4096 + ti * 8 + skips, h = memo.get(k); if (h !== undefined) return h;
      let best: Step | null = S.slice(si).every(s => s.optional) ? { cost: 0, used: [], skip: [], end: ti, spell: [] } : null;
      const score = (s: Step) => s.used.length * 10 - s.cost;
      const take = (r: Step | null, cost: number, used: number[], skip: number[], spell: Match['spell'] = []) => {
        if (!r) return; const n = { cost: r.cost + cost, used: [...used, ...r.used], skip: [...skip, ...r.skip], end: r.end, spell: [...spell, ...r.spell] };
        if (!best || score(n) > score(best)) best = n;
      };
      if (si < S.length && ti < T.length) {
        const s: Slot = S[si], sib = s.alts.flatMap(a => a.length === 1 && a[0].k === 'w' ? [a[0].t] : []);
        for (const a of s.alts) {
          // Word by word, letting small words ("of", "the") sit in between.
          let cost = 0, j = ti; const used: number[] = [], spell: Match['spell'] = [];
          let ok = true;
          for (const w of a) {
            while (used.length && T[j]?.k === 'w' && STOP.has((T[j] as { t: string }).t) && !(w.k === 'w' && w.t === (T[j] as { t: string }).t)) j++;
            const t = T[j]; const d = t ? tokCost(t, w, s.exact, sib) : Infinity;
            if (d === Infinity) { ok = false; break; }
            if (d > .3 && t.k === 'w' && w.k === 'w') spell.push({ typed: t.t, correct: w.t });
            cost += d * 4; used.push(j++);
          }
          if (ok) take(go(si + 1, j, skips), cost, used, [], spell);
          const t = T[ti], t2 = T[ti + 1], w = a[0];
          // One word typed as two ("roose velt").
          if (a.length === 1 && w.k === 'w' && w.t.length > 5 && t.k === 'w' && t2?.k === 'w' && !s.exact) {
            const joined = t.t + t2.t, d = joined === w.t ? .2 : isWord(t.t) && isWord(t2.t) ? Infinity : misspelling(joined, w.t);
            if (d <= 1.5) take(go(si + 1, ti + 2, skips), d * 4, [ti, ti + 1], [], [{ typed: `${t.t} ${t2.t}`, correct: w.t }]);
          }
          // Two words typed as one ("newyork").
          const n = S[si + 1]?.alts[0]?.[0];
          if (a.length === 1 && w.k === 'w' && n?.k === 'w' && t.k === 'w' && t.t.length > 5 && !isWord(t.t) && !s.exact) {
            const d = t.t === w.t + n.t ? .2 : misspelling(t.t, w.t + n.t);
            if (d <= 1) take(go(si + 2, ti + 1, skips), d * 4, [ti], [], [{ typed: t.t, correct: `${w.t} ${n.t}` }]);
          }
        }
        if (s.optional) take(go(si + 1, ti, skips), 0, [], []);
        if (ti > start) {
          const t = T[ti];
          if (t.k === 's' || ignorable(t, c)) take(go(si, ti + 1, skips), t.k === 'w' && STOP.has(t.t) ? 0 : 1, [], []);
          else if (skips < maxSkip && t.k === 'w' && !NEG.has(t.t)) take(go(si, ti + 1, skips + 1), 8, [], [ti]);
        }
      } else if (si < S.length && S[si].optional) take(go(si + 1, ti, skips), 0, [], []);
      memo.set(k, best); return best;
    };
    return go(0, start, 0);
  };
  // A whole-answer pattern (^) fits only when nothing meaningful is left over.
  const only1 = (p: Pattern, m: Set<number>) => !p.whole || T.every((t, i) => m.has(i) || ignorable(t, c));
  const present = (w: string) => T.some(t => t.k === 'w' && wordCost(t.t, w, false, [w]) < Infinity);
  for (const p of only ?? [...c.good, ...c.wrong]) if (!p.context || present(p.context)) for (let i = 0; i < T.length; i++) {
    if (T[i].k === 's') continue;
    const r = run(p, i);
    if (r && r.used.length && r.used[0] === i && only1(p, new Set(r.used))) out.push({ p, from: i, to: Math.max(...r.used) + 1, used: new Set(r.used), skipped: r.skip, cost: r.cost, spell: r.spell });
  }
  return out;
}
const weight = (m: Match) => m.used.size * 10 - m.cost - 3 - (m.p.good ? 0 : .5);

let compiledKey = '', compiled: Compiled, compiledData: CivicsData | undefined;
export function check(q: Question, input: string, data: CivicsData, r: Residence, today: string): Result {
  const key = `${q.id}|${r.state}|${r.district}|${today}`;
  if (key !== compiledKey || data !== compiledData) { compiled = compile(q, data, r, today); compiledKey = key; compiledData = data; }
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), echoed = flat(q.text);
  // Reading the question back is not an answer.
  if (flat(input).includes(echoed)) input = flat(input).replace(echoed, ' ');
  const c = compiled, known = lexicon(data), named = c.type === 'person' || c.type === 'place',
    // Names are never read as numbers ("Steven" is not "seven").
    T = tokenize(input.slice(0, 600), named ? () => true : w => isWord(w) || known.base.has(w) || known.people.has(w)).filter((t, i, a) => !(t.k === 's' && (i === 0 || a[i - 1].k === 's')));
  const res = (verdict: Verdict, reason: string, hits: Hit[] = []): Result => ({ verdict, reason, hits, needs: c.needs, got: hits.length });
  if (!T.some(t => t.k !== 's' && !(t.k === 'w' && (STOP.has(t.t) || FILLER.has(t.t))))) return res('unclear', 'empty');
  if (T.length > 90) return res('unclear', 'too long');
  near = false;
  if (c.type === 'number' && !q.office) return checkNumber(T, c, res);
  const all = matches(T, c, data);

  // Best set of non-overlapping matches: cover as much as possible, and pay for what is left out.
  const loss = (t: Tok) => t.k === 'w' && NEG.has(t.t) ? 15 : t.k === 'n' && !ignorable(t, c) ? 6 : ignorable(t, c) ? 0 : 2;
  const best: { s: number; ms: Match[] }[] = [{ s: 0, ms: [] }];
  for (let e = 1; e <= T.length; e++) {
    let b = { s: best[e - 1].s - loss(T[e - 1]), ms: best[e - 1].ms };
    for (const m of all) if (m.to === e) { const s = best[m.from].s + weight(m) - m.skipped.reduce((a, i) => a + loss(T[i]), 0); if (s > b.s) b = { s, ms: [...best[m.from].ms, m] }; }
    best.push(b);
  }
  const chosen = best[T.length].ms, used = new Set(chosen.flatMap(m => [...m.used]));
  const left = T.filter((t, i) => !used.has(i) && !ignorable(t, c));
  const hits: Hit[] = [];
  for (const m of chosen) if (m.p.good) {
    const it = c.items.get(m.p.item)!; if (!hits.some(h => h.key === it.key)) hits.push({ ...it, ...(m.spell.length ? { spelling: m.spell } : {}) });
  }
  // "The vice president becomes president": repeating the question's own words is not a second guess.
  const guessing = /\bor\b|[,;\n/]/i.test(input);
  const echo = (m: Match) => hits.length > 0 && !guessing && [...m.used].every(i => ignorable(T[i], c));
  const bad = chosen.filter(m => !m.p.good && !echo(m)), negated = left.some(t => t.k === 'w' && NEG.has(t.t));
  // A number printed in the very answer that matched ("Highway Act of 1956") is fine to repeat.
  const own = new Set(hits.flatMap(h => tokenize(h.label, () => true)).flatMap(t => t.k === 'n' ? [`${t.v}${t.ord}`] : []));
  const badNumber = left.some(t => (t.k === 'n' && !own.has(`${t.v}${t.ord}`)) || t.k === 'd' || t.k === 'x');
  const extras = left.filter(t => t.k === 'w' && !NEG.has(t.t)).length;
  const enough = hits.length >= c.needs, turned = left.some(t => t.k === 'w' && TURN.has(t.t));
  if (negated) return res('wrong', 'negated');
  if (bad.length) return c.needs > 1 && enough ? res('unclear', 'extra wrong item') : res('wrong', hits.length ? 'mixed with a wrong answer' : 'known wrong answer', c.needs > 1 ? hits : []);
  if (badNumber) {
    const partDate = q.type === 'date' && left.every(t => t.k !== 'x') && left.some(t => t.k === 'd' && t.y === null && q.answers.some(a => tokenize(a.text, () => true).some(x => x.k === 'd' && x.m === t.m && x.d === t.d)));
    const nums = left.filter(t => t.k !== 'w'), months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const partYear = q.type === 'date' && !hits.length && nums.length === 1 && nums[0].k === 'n' && q.answers.some(a => tokenize(a.text, () => true).some(x => x.k === 'd' && x.y === (nums[0] as { v: number }).v && left.every(t => t.k !== 'w' || t.t === months[x.m - 1])));
    return partDate || partYear ? res('unclear', 'incomplete date') : left.some(t => t.k === 'x') && !left.some(t => t.k !== 'x') && !/\d/.test(input) ? res('unclear', 'unreadable number') : res('wrong', 'wrong number');
  }
  if (enough) {
    // A known wrong answer that explains a word the match had to leave out.
    const over = new Set(T.flatMap((t, i) => !used.has(i) && !ignorable(t, c) ? [i] : []));
    if (over.size && all.some(m => !m.p.good && [...m.used].some(i => over.has(i)))) return res('unclear', 'extra word fits a wrong answer');
    if (turned) return res('unclear', 'a word that may reverse the meaning');
    const content = [...used].length;
    if (extras > (c.loose ? Math.max(1, Math.min(4, content)) : 0)) return res('unclear', 'extra words');
    return res('right', 'match', hits);
  }
  if (c.needs > 1 && hits.length) return extras && near ? res('unclear', 'one item unreadable', hits) : res('wrong', 'too few', hits);
  // Nothing matched. Close enough to deserve a second try?
  if (near) return res('unclear', 'close spelling');
  const words = T.filter(t => (t.k === 'w' && !STOP.has(t.t) && !FILLER.has(t.t) && !SOFT.has(t.t) && !c.harmless.has(t.t)) || t.k === 'n');
  const partial = words.length > 0 && c.good.some(p => {
    const req = p.slots.filter(s => !s.optional); if (req.length < 2 && !p.slots.some(s => s.optional && s.alts.length === 1)) return false;
    const n = p.slots.filter(s => words.some(t => s.alts.some(a => a.some(w => tokCost(t, w, s.exact, []) < Infinity)))).length;
    return n > 0 && n * 2 >= Math.min(req.length, 6) && extras <= n + 1;
  });
  return partial ? res('unclear', 'part of an answer') : res('wrong', 'no match');
}

function checkNumber(T: Tok[], c: Compiled, res: (v: Verdict, r: string, h?: Hit[]) => Result): Result {
  const item = [...c.items.values()][0], want = c.good.flatMap(p => p.slots.flatMap(s => s.alts.flat())).find(t => t.k === 'n') as { v: number };
  if (T.some(t => t.k === 'w' && NEG.has(t.t))) return res('wrong', 'negated');
  const nums = T.filter(t => t.k === 'n' || t.k === 'd' || t.k === 'x');
  const extra = T.filter(t => t.k === 'w' && !ignorable(t, c));
  if (!nums.length) return res('wrong', 'no number');
  if (nums.every(t => t.k === 'x' && /^[a-z]+$/.test(t.t))) return res('unclear', 'unreadable number');
  if (!nums.every(t => t.k === 'n' && t.v === want.v)) return res('wrong', 'wrong number');
  if (nums.some(t => t.k === 'n' && t.ord)) return res('unclear', 'ordinal');
  if (extra.length) return extra.some(t => t.k === 'w' && isWord(t.t)) ? res('wrong', 'different unit or qualifier') : res('unclear', 'extra words');
  return res('right', 'match', [{ ...item }]);
}
