/** Opens one GitHub issue per open problem, updates it when the text changes, closes it when the problem is gone. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Issue } from './merge';

export interface Open { number: number; title: string; body: string }
const mark = (k: string) => `<!-- key: ${k} -->`, keyOf = (b: string) => b.replace(/\r/g, '').match(/<!-- key: (.+?) -->/)?.[1];
export function plan(now: Issue[], open: Open[]) {
  const body = (i: Issue) => `${i.body}\n\nWhat to do: see "When an issue opens" in the README. This issue closes by itself once the problem is gone.\n\n${mark(i.key)}`;
  const mine = open.filter(o => keyOf(o.body)), seen = new Set<string>(), twice = mine.filter(o => { const k = keyOf(o.body)!; if (seen.has(k)) return true; seen.add(k); return false; });
  return {
    create: now.filter(i => !seen.has(i.key)).map(i => ({ title: i.title, body: body(i) })),
    edit: now.flatMap(i => { const o = mine.find(x => keyOf(x.body) === i.key); return o && (o.body.replace(/\r/g, '').trim() !== body(i).trim() || o.title !== i.title) ? [{ number: o.number, title: i.title, body: body(i) }] : []; }),
    close: [...new Set([...mine.filter(o => !now.some(i => i.key === keyOf(o.body))), ...twice])].map(o => o.number),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const gh = (...a: string[]) => execFileSync('gh', a, { encoding: 'utf8' }), now: Issue[] = existsSync('issues.json') ? JSON.parse(readFileSync('issues.json', 'utf8')) : [];
  if (process.env.CHECK_FAILED) now.push({ key: 'live-check', title: 'New data was not published: the answer checker refused it', body: `The new file did not pass the checks, so the app keeps the last good one. See the log: ${process.env.CHECK_FAILED}` });
  gh('label', 'create', 'data', '--force', '--description', 'Opened by the daily update', '--color', '0F52BA');
  const p = plan(now, JSON.parse(gh('issue', 'list', '--label', 'data', '--state', 'open', '--limit', '200', '--json', 'number,title,body')));
  for (const i of p.create) gh('issue', 'create', '--label', 'data', '--title', i.title, '--body', i.body);
  for (const i of p.edit) gh('issue', 'edit', String(i.number), '--title', i.title, '--body', i.body);
  for (const n of p.close) gh('issue', 'close', String(n), '--comment', 'Resolved: the daily update no longer sees this problem.');
  console.log(`${p.create.length} opened, ${p.edit.length} updated, ${p.close.length} closed.`);
}
