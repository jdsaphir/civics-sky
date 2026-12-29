import { expect, test } from 'vitest';
import { check } from '../src/core/checker';
import { HOME, loadData } from './helpers';

export function suite(part: number, of: number) {
const d = loadData(), today = d.checkedAt.slice(0, 10), v = (q: any, s: string) => check(q, s, d, HOME, today).verdict;
const short = (s: string) => s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/[“”]/g, '').trim();
const fixed = d.questions.filter(q => q.n % of === part && !q.office);
const lists = fixed.filter(q => q.needs > 1 && ![16, 19].includes(q.n));

test('every official answer is accepted, exactly as USCIS prints it and in everyday forms', () => {
  const bad: string[] = [];
  for (const q of fixed) {
    if (lists.includes(q)) continue;
    for (const a of q.answers) for (const s of [a.text.replace(/ \[.*\]$/, ''), a.text.replace(/ \[.*\]$/, '').toUpperCase(), short(a.text), `it's ${short(a.text)}`, `I think it's ${short(a.text)}.`, `um, ${short(a.text)}, I believe`])
      if (short(a.text) && v(q, s) !== 'right') bad.push(`${q.n}: ${s} -> ${v(q, s)}`);
  }
  expect(bad).toEqual([]);
});
test('list questions: any official items in any order, with commas, "and" or new lines', () => {
  const bad: string[] = [];
  for (const q of lists) for (let i = 0; i < q.answers.length; i++) {
    const pick = Array.from({ length: q.needs }, (_, k) => short(q.answers[(i + k * 3) % q.answers.length].text));
    if (new Set(pick).size < q.needs) continue;
    for (const s of [pick.join(', '), pick.join(' and '), pick.join('\n'), [...pick].reverse().join(', ')]) if (v(q, s) !== 'right') bad.push(`${q.n}: ${s} -> ${v(q, s)}`);
  }
  expect(bad).toEqual([]);
});
test('list questions: too few, duplicates, and one wrong item are refused', () => {
  const bad: string[] = [];
  for (const q of lists) for (let i = 0; i < q.answers.length; i++) {
    const pick = Array.from({ length: q.needs }, (_, k) => short(q.answers[(i + k) % q.answers.length].text)), few = pick.slice(1);
    for (const s of [few.join(', '), [...few, few[0]].join(', '), [...few, 'Mickey Mouse'].join(', '), [...few, 'the moon'].join(' and '), Array(q.needs).fill(pick[0]).join(', ')])
      if (v(q, s) === 'right') bad.push(`${q.n}: ${s}`);
  }
  expect(bad).toEqual([]);
});
test('negated answers are refused', () => {
  const bad: string[] = [];
  for (const q of fixed) for (const a of q.answers) for (const s of [`not ${short(a.text)}`, `it is not ${short(a.text)}`, `never ${short(a.text)}`, `anything except ${short(a.text)}`]) {
    if (q.n === 124 && /one$/.test(s)) { /* still a negation */ }
    if (v(q, s) === 'right') bad.push(`${q.n}: ${s}`);
  }
  expect(bad).toEqual([]);
});
test('empty, vague and nonsense input is never accepted', () => {
  const bad: string[] = [];
  for (const q of d.questions) if (q.n % of === part) for (const s of ['', ' ', '?', 'the', 'of', 'a', 'I', 'yes', 'no', "I don't know", 'idk', 'pass', 'maybe', 'the the the', 'United', 'and', 'or', 'asdf qwer', 'x', '...', q.text])
    if (v(q, s) === 'right') bad.push(`${q.n}: "${s}"`);
  expect(bad).toEqual([]);
});
}
