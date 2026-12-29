import { expect, test } from 'vitest';
import { check } from '../src/core/checker';
import { holder, resolve } from '../src/core/officials';
import { loadData } from './helpers';

const d = loadData(), today = d.checkedAt.slice(0, 10), Q = (n: number) => d.questions[n - 1];
const v = (n: number, s: string, state = 'TX', district = 2, on = today) => check(Q(n), s, d, { state, district }, on).verdict;
const last = (full: string) => full.replace(/,? (Jr\.|Sr\.|I{2,3}|IV)$/, '').split(' ').at(-1)!;

test('statewide and national offices: USCIS forms, full name and last name pass; others fail', () => {
  for (const n of [30, 38, 39, 57]) {
    const seat = d.seats[Q(n).office!], t = holder(seat, today).term!;
    for (const s of [t.person.full, last(t.person.full), ...(t.uscis ?? []).map(u => u.replace(/ \(.*\)/, '')), `I think it's ${t.person.full}`]) expect(v(n, s), `${n} ${s}`).toBe('right');
    for (const o of ['president', 'vicePresident', 'speaker', 'chiefJustice']) if (o !== Q(n).office) expect(v(n, holder(d.seats[o], today).term!.person.full)).not.toBe('right');
    for (const s of ['Barack Obama', 'Joe Biden', 'George Washington', 'Nancy Pelosi', `not ${t.person.full}`, `Bob ${last(t.person.full)}`, `${t.person.full} or Joe Biden`, t.person.first, 'the president']) expect(v(n, s), `${n} ${s}`).not.toBe('right');
  }
});
test('Texas and five other states, for every changing question', () => {
  for (const [st, di] of [['TX', 2], ['TX', 7], ['AK', 0], ['CA', 12], ['NY', 10], ['VT', 0], ['WY', 0], ['OH', 3]] as const) {
    const home = { state: st, district: di };
    for (const n of [23, 29, 61, 62]) {
      const r = resolve(Q(n), d, home, today); expect(r.answers.length, `${st} ${n}`).toBeGreaterThan(0);
      for (const a of r.answers) for (const s of [a.text, a.text.toUpperCase(), ...(n === 62 ? [] : [last(a.text)])]) expect(v(n, s, st, di), `${st} ${n} ${s}`).toBe('right');
      for (const [o, od] of [['FL', 1], ['MN', 5], ['GA', 6]] as const) for (const a of resolve(Q(n), d, { state: o, district: od }, today).answers) expect(v(n, a.text, st, di), `${st} ${n} ${a.text}`).not.toBe('right');
    }
  }
  expect(v(62, 'Austin')).toBe('right'); expect(v(62, 'Austen')).not.toBe('wrong'); expect(v(62, 'Houston')).not.toBe('right'); expect(v(62, 'Boston')).toBe('wrong'); expect(v(62, 'St. Paul', 'MN', 1)).toBe('right');
});
test('D.C.: no senators, no governor, no capital; the delegate or "no voting representative"', () => {
  for (const s of ['D.C. has no U.S. senators', 'none', 'we have no senators', "D.C. doesn't have senators", 'there are no senators', 'no senators']) expect(v(23, s, 'DC', 0), s).toBe('right');
  for (const s of ['Ted Cruz', 'D.C. has two senators', 'D.C. has senators', 'Eleanor Holmes Norton', 'two', 'senators']) expect(v(23, s, 'DC', 0), s).not.toBe('right');
  for (const s of ['D.C. does not have a governor', 'no governor', 'there is no governor', 'none']) expect(v(61, s, 'DC', 0), s).toBe('right');
  for (const s of ['Muriel Bowser', 'D.C. has a governor', 'Greg Abbott', 'governor']) expect(v(61, s, 'DC', 0), s).not.toBe('right');
  for (const s of ['D.C. is not a state and does not have a capital', 'D.C. is not a state', 'it does not have a capital', 'no capital']) expect(v(62, s, 'DC', 0), s).toBe('right');
  for (const s of ['Washington', 'Washington D.C.', 'D.C.', 'D.C. is a state', 'the capital']) expect(v(62, s, 'DC', 0), s).not.toBe('right');
  for (const s of ['Eleanor Holmes Norton', 'Norton', 'D.C. has no voting representative in Congress', 'no voting representatives']) expect(v(29, s, 'DC', 0), s).toBe('right');
});
test('territories: no senators, a governor, a capital, and a delegate', () => {
  for (const t of d.places.filter(p => p.kind === 'territory')) {
    expect(v(23, `${t.name} has no U.S. senators`, t.code, 0), t.name).toBe('right');
    for (const n of [29, 61, 62]) for (const a of resolve(Q(n), d, { state: t.code, district: 0 }, today).answers) expect(v(n, a.text, t.code, 0), `${t.code} ${a.text}`).toBe('right');
    expect(v(61, 'no governor', t.code, 0)).not.toBe('right');
  }
});
test('states with one seat have exactly one district, numbered 0', () => {
  expect(d.places.filter(p => p.kind === 'state' && p.atLarge).map(p => p.code).sort()).toEqual(['AK', 'DE', 'ND', 'SD', 'VT', 'WY']);
  expect(d.places.find(p => p.code === 'TX')!.districts.length).toBe(38);
  expect(d.places.filter(p => p.kind === 'state').reduce((a, p) => a + p.districts.length, 0)).toBe(435);
});
