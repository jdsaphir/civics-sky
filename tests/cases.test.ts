import { expect, test } from 'vitest';
import { check } from '../src/core/checker';
import { HOME, loadData, readCases } from './helpers';

const d = loadData(), today = d.checkedAt.slice(0, 10), cases = readCases();
const by = new Map<string, typeof cases>(); for (const c of cases) by.set(c.id, [...by.get(c.id) ?? [], c]);
for (const q of d.questions) if (!q.office) test(`${q.n}. ${q.text}`, () => {
  const mine = by.get(q.id) ?? [];
  expect(mine.filter(c => c.kind === '+').length, 'has cases to accept').toBeGreaterThan(0);
  expect(mine.filter(c => c.kind === '-').length, 'has cases to refuse').toBeGreaterThan(3);
  const wrong = mine.filter(c => (check(q, c.text, d, HOME, today).verdict === 'right') !== (c.kind === '+')).map(c => `${c.kind} ${c.text}`);
  expect(wrong).toEqual([]);
});
