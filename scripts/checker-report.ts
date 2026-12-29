/** Runs every hand-written case and prints the ones that disagree. */
import { readFileSync } from 'node:fs';
import { check, loadLanguage } from '../src/core/checker';
import { readCases } from '../tests/helpers';
import { readChecker } from './checker-file';
loadLanguage(readFileSync('data/words.txt', 'utf8'), readFileSync('data/lookalikes.txt', 'utf8'));
const d = JSON.parse(readFileSync('public/data/civics.json', 'utf8')); d.extras = readChecker();
const home = { state: 'TX', district: 1 }, today = d.checkedAt.slice(0, 10);
const n = { plus: 0, minus: 0, tilde: 0 }, bad: string[] = [], soft: string[] = [];
for (const c of readCases()) {
  const q = d.questions.find((q: any) => q.id === c.id), r = check(q, c.text, d, home, today), show = `${c.id} "${c.text.replace(/\n/g, '\\n')}" -> ${r.verdict} (${r.reason})${r.hits.length ? ' ' + r.hits.map(h => h.label).join(' + ') : ''}`;
  if (c.kind === '+') { n.plus++; if (r.verdict !== 'right') bad.push('REJECTED ' + show); }
  else if (c.kind === '-') { n.minus++; if (r.verdict === 'right') bad.push('ACCEPTED ' + show); else if (r.verdict === 'unclear') soft.push(show); }
  else { n.tilde++; if (r.verdict === 'right') bad.push('ACCEPTED ' + show); else if (r.verdict !== 'unclear') soft.push('not unclear: ' + show); }
}
console.log(n, `${bad.length} disagreements`); console.log(bad.join('\n'));
if (process.argv.includes('--soft')) console.log('\nAsks to rephrase instead of a flat "wrong":\n' + soft.join('\n')); else console.log(`${soft.length} borderline (use --soft)`);
