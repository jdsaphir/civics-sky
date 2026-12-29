export type AnswerType = 'text' | 'number' | 'date' | 'person' | 'place' | 'list';
export type Office = 'senator' | 'representative' | 'speaker' | 'president' | 'vicePresident' | 'chiefJustice' | 'governor' | 'capital';

export interface Answer { id: string; text: string }
export interface Question {
  id: string; n: number; text: string; star: boolean; section: string;
  needs: number; type: AnswerType;
  /** Official USCIS wording, untouched. */
  answers: Answer[];
  /** Official bracketed instructions, when USCIS prints them. */
  note?: string;
  /** Set when the answer depends on who holds an office, or on the state. */
  office?: Office;
}
export interface Section { id: string; part: string; name: string }
export interface TestRules { id: string; name: string; form: string; bank: number; ask: number; pass: number; fail: number }

export interface Person { full: string; first: string; last: string; nick?: string; middle?: string; suffix?: string }
export interface Term {
  person: Person;
  /** Forms printed by USCIS itself. */
  uscis?: string[];
  start: string | null;
  end: string | null;
  /** Only the year is known (governors). */
  endYear?: number;
  /** Sources that agreed on this person. */
  sources: string[];
}
export interface Seat {
  /** Sorted by start date. May contain a confirmed future term. */
  terms: Term[];
  status: 'ok' | 'checking' | 'vacant';
  /** Only stored when it differs from the file's own checkedAt. */
  checkedAt?: string;
  note?: string;
  /** Names a lagging source still shows, already looked at. */
  stale?: Record<string, string>;
}
export interface Place { code: string; name: string; kind: 'state' | 'dc' | 'territory'; capital: string | null; districts: number[]; atLarge: boolean }

/** Unofficial help for the answer checker. Never shown as a USCIS answer. */
export interface Extra {
  /** Pattern strings by answer index ("0") or item key. */
  accept?: Record<string, string[]>;
  /** Replaces "one item per official answer" for composite answers. */
  items?: { key: string; label: string; answers: number[] }[];
  /** Descriptive answer: a few unknown words are tolerated. */
  loose?: boolean;
  /** Harmless extra words for this question. */
  ctx?: string;
  /** Plausible wrong answers, as patterns. */
  wrong?: string[];
  /** Do not derive patterns from these official answers. */
  manual?: number[];
}
export interface SourceState { ok: boolean; lastOk: string | null; fails: number; error?: string }
export interface Change { at: string; questions: string[]; seat?: string; old: string; new: string; kind: 'official' | 'question' | 'answers' }

export interface CivicsData {
  schema: 1;
  version: string;
  checkedAt: string;
  questionsCheckedAt: string;
  test: TestRules;
  sections: Section[];
  questions: Question[];
  extras: Record<string, Extra>;
  places: Place[];
  seats: Record<string, Seat>;
  changes: Change[];
  sources: Record<string, SourceState>;
  pdfHash: string;
}
export interface Residence { state: string; district: number | null }
