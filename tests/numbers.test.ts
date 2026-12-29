import { expect, test } from 'vitest';
import { check } from '../src/core/checker';
import { HOME, loadData } from './helpers';

const d = loadData(), today = d.checkedAt.slice(0, 10), ok = (q: any, s: string) => check(q, s, d, HOME, today).verdict === 'right';
const ones = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), tens = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
export const say = (n: number): string => n < 20 ? ones[n] : n < 100 ? tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '') : n < 1000 ? `${ones[Math.floor(n / 100)]} hundred${n % 100 ? ' ' + say(n % 100) : ''}` : `${say(Math.floor(n / 1000))} thousand${n % 1000 ? ' ' + say(n % 1000) : ''}`;
const year = (n: number) => `${say(Math.floor(n / 100))} ${n % 100 < 10 ? 'oh ' : ''}${say(n % 100)}`;
/** Digits missing, added, swapped or changed. */
export const mutate = (n: string) => {
  const out = new Set<string>();
  for (let i = 0; i < n.length; i++) {
    out.add(n.slice(0, i) + n.slice(i + 1)); if (i) out.add(n.slice(0, i - 1) + n[i] + n[i - 1] + n.slice(i + 1));
    for (let c = 0; c < 10; c++) { out.add(n.slice(0, i) + c + n.slice(i + 1)); out.add(n.slice(0, i) + c + n.slice(i)); out.add(n.slice(0, i + 1) + c + n.slice(i + 1)); }
  }
  out.delete(n); out.delete(''); return [...out];
};
const numeric = d.questions.filter(q => q.type === 'number');

test.each(numeric.map(q => [q.n, q] as const))('question %i accepts its number and no other from 0 to 1,100, as digits and as words', (_, q) => {
  const want = Number(q.answers[0].text.match(/\((\d+)\)/)![1]), unit = /years$/.test(q.answers[0].text) ? ' years' : '';
  for (const s of [String(want), say(want), say(want).replace('-', ' '), want + unit, `it's ${say(want)}${unit}`, `${want}.`]) expect(ok(q, s), s).toBe(true);
  const bad: string[] = [];
  for (let n = 0; n <= 1100; n++) if (n !== want) for (const s of [String(n), say(n)]) if (ok(q, s)) bad.push(s);
  for (const m of mutate(String(want))) for (const s of [m, m + unit, `it's ${m}`, `${want} or ${m}`, `${m}, ${want}`]) if (Number(m) !== want || m[0] === '0') if (ok(q, s)) bad.push(s);
  for (const s of [`-${want}`, `${want}.5`, `${want}%`, `$${want}`, `${want} months`, `${want} days`, `${want}00`, `more than ${want}`, `less than ${want}`, `about ${want}`, `almost ${want}`, `not ${want}`, `${want}/2`, `1/${want}`, `${want}+1`]) if (ok(q, s)) bad.push(s);
  expect(bad).toEqual([]);
});
test('no answer that contains a number survives a changed number', () => {
  const bad: string[] = [];
  for (const q of d.questions) for (const a of q.answers) {
    const text = a.text.replace(/\bTwenty-seven|One hundred|Six|Four hundred thirty-five|Two|Four|Nine|Five\b/g, m => q.type === 'number' ? '' : m);
    for (const m of text.matchAll(/\d+/g)) for (const x of mutate(m[0])) {
      const s = text.slice(0, m.index) + x + text.slice(m.index! + m[0].length);
      if (Number(x) !== Number(m[0]) && ok(q, s)) bad.push(`${q.n}: ${s}`);
    }
  }
  expect(bad).toEqual([]);
});
test('years and amendments alone: every other value is refused', () => {
  const bad: string[] = [], Q = (n: number) => d.questions[n - 1];
  for (const [n, y] of [[98, 1870], [102, 1920], [104, 1929]] as const) {
    for (const s of [String(y), year(y), `in ${y}`]) expect(ok(Q(n), s), s).toBe(true);
    for (let v = 1000; v < 2100; v++) if (v !== y) for (const s of [String(v), ...(v % 100 >= 10 ? [year(v)] : [])]) if (ok(Q(n), s)) bad.push(`${n}: ${s}`);
    for (const m of mutate(String(y))) if (ok(Q(n), m)) bad.push(`${n}: ${m}`);
  }
  const ord = (v: number) => v + (v % 100 > 10 && v % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] ?? 'th');
  const right: Record<number, number[]> = { 37: [22], 97: [14], 98: [15], 102: [19], 71: [16], 63: [15, 19, 24, 26], 60: [], 5: [] };
  for (const [n, want] of Object.entries(right)) for (let v = 1; v <= 130; v++) if (!want.includes(v) && ok(Q(+n), `the ${ord(v)} amendment`)) bad.push(`${n}: ${ord(v)}`);
  const pres: Record<number, number> = { 86: 1, 87: 3, 88: 4, 94: 16, 107: 34 };
  for (const [n, want] of Object.entries(pres)) for (let v = 1; v <= 130; v++) if ((v === want) !== ok(Q(+n), `${ord(v)} president`)) bad.push(`${n}: ${ord(v)} president`);
  for (let v = 0; v <= 200; v++) if (v !== 13 && ok(Q(121), `${v} colonies`)) bad.push(`121: ${v}`);
  for (let v = 0; v <= 200; v++) if (v !== 50 && ok(Q(122), `${v} states`)) bad.push(`122: ${v}`);
  expect(bad).toEqual([]);
});
test('July 4, 1776: common formats pass, every other day, month and nearby year fails', () => {
  const q = d.questions[78], M = 'January February March April May June July August September October November December'.split(' ');
  for (const s of ['July 4, 1776', 'July 4 1776', 'july 4th 1776', '4 July 1776', '7/4/1776', '07/04/1776', '7-4-1776', '1776-07-04', 'Jul 4, 1776', 'the fourth of July, seventeen seventy-six', 'July fourth, seventeen seventy six', 'on July 4th of 1776']) expect(ok(q, s), s).toBe(true);
  const bad: string[] = [];
  M.forEach((m, i) => { for (let day = 1; day <= 31; day++) if (!(i === 6 && day === 4)) for (const s of [`${m} ${day}, 1776`, `${i + 1}/${day}/1776`]) if (ok(q, s)) bad.push(s); });
  for (let y = 1600; y <= 2030; y++) if (y !== 1776) for (const s of [`July 4, ${y}`, `7/4/${y}`, `July fourth ${year(y)}`]) if (ok(q, s)) bad.push(s);
  for (const y of mutate('1776')) if (ok(q, `July 4, ${y}`)) bad.push(y);
  for (const s of ['July 4', '1776', 'July 1776', '4th of July']) if (ok(q, s)) bad.push(s);
  expect(bad).toEqual([]);
});
