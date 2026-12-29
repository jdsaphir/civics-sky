/** Daily job: read every source, merge, validate, write public/data/civics.json and a list of issues to open. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { CivicsData } from '../src/core/types';
import { validateData } from '../src/core/validate';
import { fetchAll } from './sources';
import { merge } from './merge';
import { readChecker } from './checker-file';

const FILE = 'public/data/civics.json';
const prev = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) as CivicsData : undefined;
const extras = readChecker();
const now = new Date().toISOString();
const { data, issues } = merge(prev, await fetchAll(now.slice(0, 10)), extras, now);
const bad = validateData(data);
if (bad.length) { console.error('Not published:\n' + bad.join('\n')); process.exit(1); }
writeFileSync(FILE + '.tmp', JSON.stringify(data));
renameSync(FILE + '.tmp', FILE);
writeFileSync('issues.json', JSON.stringify(issues, null, 1));
const st = Object.values(data.seats);
console.log(`${data.questions.length} questions; ${st.filter(s => s.status === 'ok').length} seats confirmed, ${st.filter(s => s.status === 'vacant').length} vacant, ${st.filter(s => s.status === 'checking').length} being checked.`);
for (const [k, s] of Object.entries(data.sources)) if (!s.ok) console.log(`  source ${k}: ${s.error}`);
for (const c of data.changes.filter(c => c.at === now.slice(0, 10))) console.log(`  changed: ${c.seat ?? c.questions} ${c.old} -> ${c.new}`);
for (const i of issues) console.log(`  issue: ${i.title}\n${i.body.replace(/^/gm, '      ')}`);
