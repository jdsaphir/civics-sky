/** Quick look: npx tsx scripts/try-checker.ts 23 "ted cruz" [TX] [district] */
import { readFileSync } from 'node:fs';
import { check, loadLanguage } from '../src/core/checker';
loadLanguage(readFileSync('data/words.txt', 'utf8'), readFileSync('data/lookalikes.txt', 'utf8'));
const d = JSON.parse(readFileSync('public/data/civics.json', 'utf8'));
const [n, a, st = 'TX', di = '1'] = process.argv.slice(2);
console.log(check(d.questions[+n - 1], a, d, { state: st, district: +di }, d.checkedAt.slice(0, 10)));
