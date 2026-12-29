import { expect, test } from 'vitest';
import { check } from '../src/core/checker';
import { holder } from '../src/core/officials';
import { loadData } from './helpers';

export function suite(part: number, of: number) {
const d = loadData(), today = d.checkedAt.slice(0, 10);
const v = (n: number, s: string, state: string, district: number) => check(d.questions[n - 1], s, d, { state, district }, today).verdict;
test('every current official in the country is accepted for the right seat, by full and last name', () => {
  const bad: string[] = [];
  for (const [k, s] of Object.entries(d.seats).filter((_, i) => i % of === part)) {
    const t = holder(s, today).term, [o, st, n] = k.split(':'); if (!t || !st || s.status === 'vacant') continue;
    const q = o === 'gov' ? 61 : o === 'sen' ? 23 : 29, di = o === 'rep' ? +n : d.places.find(p => p.code === st)!.districts[0];
    for (const x of [t.person.full, t.person.last, `${t.person.first} ${t.person.last}`]) if (v(q, x, st, di) !== 'right') bad.push(`${k} ${x} ${v(q, x, st, di)}`);
  }
  expect(bad).toEqual([]);
});
}
