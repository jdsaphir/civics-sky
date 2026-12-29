/** Writes the list of common English words. The checker uses it so a real word is never taken for a misspelling. */
import { readFileSync, writeFileSync } from 'node:fs';
const w = new Set<string>();
for (const n of [10, 20, 35, 40, 50]) for (const d of ['english', 'american']) for (const x of JSON.parse(readFileSync(`node_modules/wordlist-english/${d}-words-${n}.json`, 'utf8'))) if (/^[a-z]{2,}$/.test(x)) w.add(x);
writeFileSync('data/words.txt', [...w].sort().join('\n'));
console.log(w.size, 'words');
