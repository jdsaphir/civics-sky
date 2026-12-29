import { readFileSync } from 'node:fs';
import type { Extra } from '../src/core/types';

/** Reads data/checker.txt into the "extras" block of the data file. */
export function readChecker(path = 'data/checker.txt'): Record<string, Extra> {
  const out: Record<string, Extra> = {}; let cur: Extra | undefined; const alias: [string, string][] = [];
  const split = (s: string) => s.split(' ; ').map(x => x.trim()).filter(Boolean);
  readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
    line = line.trim(); if (!line || line.startsWith('#')) return;
    const q = line.match(/^(q\d{3}\w?)(?:\s+(.*))?$/);
    if (q) {
      cur = out[q[1]] = {}; const same = q[2]?.match(/^= (q\w+)$/);
      if (same) { alias.push([q[1], same[1]]); return; }
      for (const o of q[2]?.split(' ') ?? []) if (o === 'loose') cur.loose = true; else if (o.startsWith('ctx=')) cur.ctx = o.slice(4).replace(/,/g, ' ');
      return;
    }
    if (!cur) throw new Error(`${path}:${i + 1}: line outside a question`);
    if (line.startsWith('!')) { cur.wrong = [...cur.wrong ?? [], ...split(line.slice(1))]; return; }
    if (/^-\d/.test(line)) { cur.manual = split(line).map(x => +x.slice(1)); return; }
    const it = line.match(/^@(\w+) (.+) = ([\d,]+)$/);
    if (it) { (cur.items ??= []).push({ key: it[1], label: it[2], answers: it[3].split(',').map(Number) }); return; }
    const a = line.match(/^(\w+): (.+)$/); if (!a) throw new Error(`${path}:${i + 1}: cannot read "${line}"`);
    (cur.accept ??= {})[a[1]] = split(a[2]);
  });
  for (const [to, from] of alias) out[to] = out[from];
  return out;
}
export const readLookalikes = (path = 'data/lookalikes.txt') => readFileSync(path, 'utf8');
