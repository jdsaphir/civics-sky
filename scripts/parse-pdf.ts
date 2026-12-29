import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { AnswerType, Office, Question, Section, TestRules } from '../src/core/types';

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
export interface ParsedPdf { form: string; rules: Omit<TestRules, 'fail' | 'id' | 'name'>; title: string; sections: Section[]; questions: Question[] }

/** Text lines of the PDF, top to bottom, with page furniture removed. */
export async function pdfLines(bytes: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data: Uint8Array.from(bytes), verbosity: 0 }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items as any[];
    const rows: { y: number; parts: { x: number; s: string }[] }[] = [];
    for (const it of items) {
      if (!it.str?.trim()) { if (it.str) rows.at(-1)?.parts.push({ x: it.transform[4], s: ' ' }); continue; }
      const y = it.transform[5];
      let row = rows.find(r => Math.abs(r.y - y) < 4);
      if (!row) rows.push(row = { y, parts: [] });
      row.parts.push({ x: it.transform[4], s: it.str });
    }
    // The 65/20 asterisk is raised or lowered against its line: attach it to the nearest numbered row.
    for (const r of rows.filter(r => r.parts.map(x => x.s).join('').trim() === '*')) {
      const near = rows.filter(o => o !== r && /^\s*\d{1,3}\./.test([...o.parts].sort((a, b) => a.x - b.x).map(x => x.s).join('')))
        .sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0];
      if (near && Math.abs(near.y - r.y) < 12) { near.parts.push({ x: -1, s: '* ' }); rows.splice(rows.indexOf(r), 1); }
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      const s = r.parts.sort((a, b) => a.x - b.x).map(x => x.s).join('')
        .replace(/\s+/g, ' ').replace(/uscis\.gov\/citizenship(?!\/)/g, '').replace(/\b\d+ of 19\b/g, '').trim();
      if (s) out.push(s);
    }
  }
  return out;
}

export function classify(text: string, answers: string[]): { needs: number; type: AnswerType; office?: Office } {
  let office: Office | undefined;
  if (/U\.S\. senators now\?/i.test(text)) office = 'senator';
  else if (/^Name your U\.S\. representative/i.test(text)) office = 'representative';
  else if (/Speaker of the House.* now\?/i.test(text)) office = 'speaker';
  else if (/name of the President.* now\?/i.test(text)) office = 'president';
  else if (/name of the Vice President.* now\?/i.test(text)) office = 'vicePresident';
  else if (/Chief Justice.* now\?/i.test(text)) office = 'chiefJustice';
  else if (/governor of your state now\?/i.test(text)) office = 'governor';
  else if (/capital of your state\?/i.test(text)) office = 'capital';
  let needs = 1;
  const m = text.match(/\b(?:Name|What are(?: the)?|Name the) (two|three|four|five|six)\b/i);
  if (m) needs = WORDS[m[1].toLowerCase()];
  const date = answers.length > 0 && answers.every(a => /^(?:[A-Z][a-z]+ \d{1,2}, )?\d{4}$/.test(a));
  const number = !date && answers.length > 0 && answers.every(a => /^[A-Z][a-z -]+ \(\d+\)( years)?$/.test(a));
  let type: AnswerType = 'text';
  if (office === 'capital') type = 'place';
  else if (office) type = 'person';
  else if (needs > 1) type = 'list';
  else if (date || (/^When /.test(text) && answers.some(a => /\d{4}/.test(a)))) type = 'date';
  else if (number) type = 'number';
  else if (/^(Who (wrote|was president)|Name one leader)|Name one of the writers/.test(text)) type = 'person';
  else if (/^(Where is|What is the capital|What territory)/.test(text)) type = 'place';
  return { needs, type, office };
}

export function parseLines(lines: string[]): ParsedPdf {
  const all = lines.join(' ');
  const num = (re: RegExp, what: string) => { const m = all.match(re); if (!m) throw new Error(`PDF: cannot find ${what}`); return Number(m[1]); };
  const rules = {
    form: all.match(/M-\d+ \([\d/]+\)/)?.[0] ?? '',
    bank: num(/(\d+) Civics Questions and Answers/, 'number of questions'),
    ask: num(/answer up to (\d+) out of the/, 'questions asked'),
    pass: num(/answer at least (\d+) questions correctly/, 'passing score'),
  };
  const title = all.match(/Civics Questions and Answers \((.*?)\)/)?.[1] ?? '';
  const sections: Section[] = [];
  const qs: { n: number; text: string; star: boolean; section: string; answers: string[] }[] = [];
  let part = '', q: (typeof qs)[number] | null = null, inAnswers = false, closed = false;
  const start = lines.findIndex(l => /^AMERICAN GOVERNMENT/.test(l));
  if (start < 0) throw new Error('PDF: first section not found');
  for (const line of lines.slice(start)) {
    if (/^[A-Z][A-Z ]{8,}$/.test(line)) { part = line; q = null; continue; }
    const sec = line.match(/^([A-Z]): (.+)$/);
    if (sec && !line.includes('•')) { sections.push({ id: `s${sections.length + 1}`, part, name: sec[2] }); q = null; continue; }
    const m = line.match(/^(\* ?)?(\d{1,3})\. (.+)$/);
    if (m && Number(m[2]) === qs.length + 1) {
      q = { n: Number(m[2]), text: m[3], star: !!m[1], section: sections.at(-1)!.id, answers: [] };
      qs.push(q); inAnswers = false; closed = false; continue;
    }
    if (!q) continue;
    if (line.startsWith('•')) { inAnswers = true; closed = false; q.answers.push(line.slice(1).trim()); continue; }
    if (/^For a complete list of tribes/.test(line)) { closed = true; continue; }
    if (closed) continue;
    if (inAnswers) q.answers[q.answers.length - 1] += ' ' + line; else q.text += ' ' + line;
  }
  const questions = qs.map<Question>(r => {
    let note: string | undefined;
    const answers = r.answers.map(a => a.replace(/\s+/g, ' ').trim());
    if (answers.length === 1 && /^(Answers will vary|Visit uscis)/.test(answers[0])) note = answers.pop();
    const id = `q${String(r.n).padStart(3, '0')}`;
    return { id, n: r.n, text: r.text, star: r.star, section: r.section, ...classify(r.text, answers),
      answers: answers.map((text, i) => ({ id: `${id}.${i}`, text })), ...(note ? { note } : {}) };
  });
  return { form: rules.form, rules, title, sections, questions };
}
export const parsePdf = async (b: Uint8Array) => parseLines(await pdfLines(b));
