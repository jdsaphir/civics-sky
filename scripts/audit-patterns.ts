/** Lists accepted patterns that need only one word, for a human eye. */
import { readChecker } from './checker-file';
import { parsePattern } from '../src/core/pattern';
import { loadData } from '../tests/helpers';
const d = loadData();
for (const [id, x] of Object.entries(readChecker())) {
  const q = d.questions.find(q => q.id === id)!;
  const l = Object.entries(x.accept ?? {}).flatMap(([k, v]) => v.filter(s => parsePattern(s, k).slots.filter(s => !s.optional).length <= 1).map(s => `${k}: ${parsePattern(s, k).slots.filter(s => !s.optional).map(s => s.alts.map(a => a.map((t: any) => t.t ?? (t.k === 'n' ? '#' + t.v : 'date')).join('_')).join('|')).join('') || '!!NOTHING REQUIRED'}`));
  if (l.length) console.log(q.n, l.join(' ; '));
}
