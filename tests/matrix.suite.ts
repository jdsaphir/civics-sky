import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { check } from '../src/core/checker';
import { HOME, loadData } from './helpers';

export function suite(part: number, of: number) {

/** Every official answer in the test, tried on every other question. Each surprising "right" was read by a person and listed in cross-ok.txt. */
const d = loadData(), today = d.checkedAt.slice(0, 10);
const short = (s: string) => s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/[“”]/g, '').trim();
test('answers to other questions are not accepted, except the reviewed ones', () => {
  const okd = new Set(readFileSync('tests/cross-ok.txt', 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));
  const all = [...new Set(d.questions.flatMap(q => q.answers.map(a => short(a.text))))].filter(Boolean), bad: string[] = [];
  for (const q of d.questions) if (q.n % of === part && !q.office && q.needs === 1) {
    const mine = new Set(q.answers.map(a => short(a.text)));
    for (const s of all) if (!mine.has(s) && check(q, s, d, HOME, today).verdict === 'right') { const l = `${q.id} | ${s}`; if (!okd.has(l)) bad.push(l); }
  }
  expect(bad).toEqual([]);
}, 120000);
}
