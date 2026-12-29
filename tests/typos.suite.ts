import { expect, test } from 'vitest';
import { check, isWord } from '../src/core/checker';
import { HOME, loadData } from './helpers';

export function suite(part: number, of: number) {

const d = loadData(), today = d.checkedAt.slice(0, 10);
const short = (s: string) => s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/[“”]/g, '').trim();
/** One realistic slip per long word: drop, double or swap a letter, or change a vowel. */
function slips(w: string): string[] {
  const m = Math.floor(w.length / 2), out = [w.slice(0, m) + w.slice(m + 1), w.slice(0, m) + w[m] + w.slice(m), w.slice(0, m) + w[m + 1] + w[m] + w.slice(m + 2)];
  const v = w.slice(1).search(/[aeiou]/i) + 1; if (v > 0) out.push(w.slice(0, v) + ({ a: 'e', e: 'i', i: 'e', o: 'u', u: 'o' } as any)[w[v].toLowerCase()] + w.slice(v + 1));
  return out.filter(x => x.toLowerCase() !== w.toLowerCase() && !isWord(x.toLowerCase()));
}
test('one-letter slips in long words are forgiven, and never matched to a different answer', () => {
  let n = 0, right = 0; const other: string[] = [], missed: string[] = [];
  for (const q of d.questions) if (q.n % of === part && !q.office && q.needs === 1 && q.type !== 'number') q.answers.forEach((a, i) => {
    for (const w of new Set(short(a.text).match(/[A-Za-z]{6,}/g) ?? [])) for (const t of slips(w)) {
      const s = short(a.text).replace(w, t), r = check(q, s, d, HOME, today); n++;
      if (r.verdict === 'right') { right++; const texts = new Set([a.text, ...q.answers.filter(b => short(b.text).toLowerCase().includes(short(a.text).toLowerCase()) || short(a.text).toLowerCase().includes(short(b.text).toLowerCase())).map(b => b.text)]); if (![35, 95].includes(q.n) /* there, a shorter official answer says the same */ && !r.hits.some(h => texts.has(h.label) || h.key === String(i))) other.push(`${q.n}: ${s} -> ${r.hits.map(h => h.label)}`); }
      else missed.push(`${q.n}: ${s} -> ${r.verdict}`);
    }
  });
  console.log(`misspellings: ${right} of ${n} accepted (${(100 * right / n).toFixed(1)}%). Not accepted, e.g.:\n  ${missed.slice(0, 40).join('\n  ')}`);
  expect(other).toEqual([]);
  expect(right / n).toBeGreaterThan(.93);
});
}
