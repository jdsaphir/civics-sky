import { readFileSync } from 'node:fs';
import type { CivicsData } from '../src/core/types';
import { loadLanguage } from '../src/core/checker';
import { readChecker } from '../scripts/checker-file';

export interface Case { id: string; kind: '+' | '-' | '~'; text: string }
export function readCases(): Case[] {
  const out: Case[] = []; let id = '';
  for (const l of readFileSync('tests/cases.txt', 'utf8').split('\n')) {
    if (!l.trim() || l.startsWith('#')) continue;
    if (/^q\d+/.test(l)) { id = l.trim(); continue; }
    for (const text of l.slice(2).split(' ; ')) out.push({ id, kind: l[0] as Case['kind'], text: text.trim().replace(/\\n/g, '\n') });
  }
  return out;
}
/** A frozen copy keeps tests steady. The daily job sets CIVICS_DATA to check the new file itself. */
export function loadData(): CivicsData {
  loadLanguage(readFileSync('data/words.txt', 'utf8'), readFileSync('data/lookalikes.txt', 'utf8'));
  const d = JSON.parse(readFileSync(process.env.CIVICS_DATA ?? 'tests/fixture.json', 'utf8')) as CivicsData;
  d.extras = readChecker(); return d;
}
export const HOME = { state: 'WY', district: 0 };
