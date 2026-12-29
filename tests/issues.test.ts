import { expect, test } from 'vitest';
import { plan } from '../scripts/issues';
const a = { key: 'seat gov:TX', title: 'Governor', body: 'Two names.' }, c = plan([a], []).create[0];
test('one issue per problem: opened once, updated when it changes, closed when it is gone', () => {
  const open = [{ number: 4, ...c }];
  expect(plan([a], [])).toMatchObject({ create: [{ title: 'Governor' }], edit: [], close: [] });
  expect(plan([a], open)).toEqual({ create: [], edit: [], close: [] });
  expect(plan([a], [{ ...open[0], body: c.body.replace(/\n/g, '\r\n') }])).toEqual({ create: [], edit: [], close: [] });
  expect(plan([{ ...a, body: 'Three names.' }], open).edit).toHaveLength(1);
  expect(plan([], open).close).toEqual([4]);
  expect(plan([a], [...open, { number: 5, ...c }]).close).toEqual([5]);
  expect(plan([], [{ number: 9, title: 'Written by a person', body: 'hi' }]).close).toEqual([]);
});
