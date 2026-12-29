/**
 * Independent check: re-reads the official PDF with a different engine (Poppler's pdftotext)
 * and compares every question, answer, asterisk and section with the published data file.
 * Usage: npm run verify-data [-- path/to/official.pdf]   (downloads the PDF when no path is given)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CivicsData } from '../src/core/types';
import { get, URLS } from './sources';

let pdf = process.argv[2];
if (!pdf) { pdf = join(mkdtempSync(join(tmpdir(), 'civics-')), 'q.pdf'); writeFileSync(pdf, (await get(URLS.pdf)).bytes); }
const raw = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', pdf, '-'], { encoding: 'utf8' });
const data = JSON.parse(readFileSync('public/data/civics.json', 'utf8')) as CivicsData;

// Flatten the PDF to one string, then walk it: each question must follow the previous one with nothing left between.
let text = raw.replace(/\f/g, '\n').split('\n')
  .map(l => l.replace(/\b\d+ of 19\b/g, '').replace(/uscis\.gov\/citizenship(?!\/)/g, '')).join('\n');
text = text.slice(text.indexOf('AMERICAN GOVERNMENT')).replace(/\s+/g, ' ').trim();
const errors: string[] = [];
let pos = 0, section = '', part = '';
const eat = (want: string, what: string) => {
  while (text[pos] === ' ') pos++;
  if (text.startsWith(want, pos)) { pos += want.length; return true; }
  errors.push(`${what}: expected "${want}" but the PDF has "${text.slice(pos, pos + 80)}"`);
  const next = text.indexOf(want, pos); if (next >= 0) pos = next + want.length;
  return false;
};
let answers = 0;
for (const q of data.questions) {
  const s = data.sections.find(s => s.id === q.section)!;
  if (s.part !== part) eat(part = s.part, 'part heading');
  if (s.id !== section) { section = s.id; pos += text.slice(pos).match(/^ *[A-Z]: /)?.[0].length ?? 0; eat(s.name, 'section heading'); }
  while (text[pos] === ' ') pos++;
  const star = text[pos] === '*';
  if (star) pos++;
  if (star !== q.star) errors.push(`question ${q.n}: asterisk is ${star} in the PDF, ${q.star} in the data`);
  eat(`${q.n}. ${q.text}`, `question ${q.n}`);
  for (const a of q.note ? [q.note] : q.answers.map(a => a.text)) { eat(`• ${a}`, `question ${q.n} answer`); answers++; }
  if (/tribe/.test(q.text)) eat('For a complete list of tribes, please visit bia.gov.', 'tribes footnote');
}
if (text.slice(pos).trim()) errors.push(`text left over at the end: "${text.slice(pos, pos + 120)}"`);
if (data.questions.length !== data.test.bank) errors.push(`expected ${data.test.bank} questions, found ${data.questions.length}`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`OK: ${data.questions.length} questions and ${answers} answers match the official PDF word for word; ${data.questions.filter(q => q.star).length} asterisks match.`);
