import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Question } from '../core/types';
import { check, type Result } from '../core/checker';
import { place } from '../core/officials';
import type { Mode } from '../core/progress';
import * as S from '../core/session';
import { answer, begin, correct, data, go, residence, saved, setSetting, today, type View } from './store';
import { Answers, Star, Tag, Tip, plural } from './parts';
import { Icon } from './icons';
import { Flight } from './sky';
import * as fx from './feedback';
import { canListen, canSpeak, hush, listen, onDevice, speak, type Listener } from './voice';

export const MODE: Record<Mode, string> = { practice: 'Practice', survival: 'Survival', test: 'Test', weak: 'Weak spots' };
/** Changing questions say which place is meant. */
const about = (q: Question) => { if (!q.office || !['senator', 'representative', 'governor', 'capital'].includes(q.office)) return ''; const r = residence(), p = place(data, r.state); return `For ${p?.name ?? r.state}${q.office === 'representative' && r.district ? `, district ${r.district}` : ''}`; };

export function Play({ mode }: { mode: Mode }) {
  const s = saved.active[mode];
  const [fb, setFb] = useState<{ i: number; r: Result; gave: string } | null>(null);
  const [text, setText] = useState(''), [retry, setRetry] = useState(''), [hint, setHint] = useState('');
  const [mic, setMic] = useState<'off' | 'on' | 'ask'>('off'), [shown, setShown] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), next = useRef<HTMLButtonElement>(null), ear = useRef<Listener | null>(null), before = useRef('');
  const qid = s && (fb ? s.results[fb.i]?.q : S.current(s)), q = data.questions.find(x => x.id === qid);
  const oral = !!s?.interview && !shown;

  const stopMic = () => { ear.current?.stop(); ear.current = null; setMic('off'); };
  const read = (then?: () => void) => { if (q) { stopMic(); speak(q.text, then); } };
  useEffect(() => { if (!s || (!q && !fb)) { const d = saved.active[mode]; if (d && S.ended(d)) go({ name: 'done', mode, session: d }, true); else go({ name: 'home' }, true); } });
  useEffect(() => {
    if (!q || fb) return;
    if (s?.interview) read(() => { if (saved.settings.voiceOk && canListen) void hear(); }); else { if (saved.settings.autoRead) read(); field.current?.focus({ preventScroll: true }); }
  }, [qid, !!fb]);
  useLayoutEffect(() => { if (!fb) return; next.current?.focus({ preventScroll: true }); const v = document.querySelector<HTMLElement>('.verdict'), g = v?.parentElement; if (v && g) { const top = v.getBoundingClientRect().top - g.getBoundingClientRect().top; if (top + 150 > g.clientHeight) g.scrollTop += top - 12; } }, [fb]);
  useEffect(() => () => { hush(); ear.current?.stop(); }, []);
  useEffect(() => { const el = field.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 132)}px`; } }, [text]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); leave(); } else if (e.altKey && e.key.toLowerCase() === 'r') { e.preventDefault(); read(); } else if (e.altKey && e.key.toLowerCase() === 'm' && canListen && !fb) { e.preventDefault(); mic === 'on' ? stopMic() : void hear(); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  if (!s || !q) return null;

  async function hear() {
    if (!saved.settings.voiceOk && !(await onDevice())) { setMic('ask'); return; }
    setHint(''); before.current = text.trim(); setMic('on');
    ear.current = await listen({ text: t => setText([before.current, t].filter(Boolean).join(' ')), end: () => { ear.current = null; setMic('off'); }, error: m => { setHint(m); setMic('off'); } });
    if (!ear.current) setMic('off');
  }
  const leave = () => { hush(); stopMic(); go({ name: 'home' }); };
  function settle(r: Result, ok: boolean, gave: string) {
    stopMic(); hush();
    const i = s!.results.length, bestNow = s!.bestBefore ?? 0, run = S.runLength(s!) + 1;
    answer(mode, q!.id, gave, r, ok);
    if (ok) { if (mode === 'survival' && bestNow > 0 && run === bestNow + 1) fx.record(); else fx.right(mode === 'test' ? 0 : run); } else fx.wrong();
    setText(''); setRetry(''); setHint('');
    if (mode === 'test') { setShown(false); const n = saved.active.test!; if (S.ended(n)) go({ name: 'done', mode, session: n }, true); return; }
    setFb({ i, r, gave });
  }
  function submit() {
    const gave = text.trim(), r = check(q!, gave, data, residence(), today());
    if (r.reason === 'empty') { setHint('Type or say an answer first.'); field.current?.focus(); return; }
    if (r.verdict === 'unclear' && !retry) { stopMic(); setRetry(gave); setHint(''); setText(''); fx.again(); field.current?.focus(); return; }
    settle(r, r.verdict === 'right', gave);
  }
  const giveUp = () => settle({ verdict: 'wrong', hits: [], needs: q.needs, got: 0, reason: 'skipped' }, false, '');
  function forward() { setFb(null); setShown(false); const n = saved.active[mode]; if (n && S.ended(n)) go({ name: 'done', mode, session: n }, true); }

  const c = S.count(s), done = s.results.length - (fb ? 1 : 0), run = S.runLength(s), best = s.bestBefore ?? 0, out = fb && s.results[fb.i], over = S.ended(s);
  return <main class="play">
    <header class="playbar">
      <button class="round" aria-label="Leave. Your place is saved." onClick={leave}><Icon n="close" /></button>
      <h1>{MODE[mode]}{s.interview ? ', interview style' : ''}</h1>
      {mode === 'test' ? <p class="counters" aria-label={`${c.right} correct of ${s.rules.pass} to pass, ${c.wrong} wrong of ${s.rules.fail} allowed`}><span class="ok"><Icon n="check" size={16} />{c.right}<small>/{s.rules.pass}</small></span><span class="bad"><Icon n="cross" size={16} />{c.wrong}<small>/{s.rules.fail}</small></span></p>
        : mode === 'survival' ? <p class="counters"><span>Best {Math.max(best, run)}</span></p> : <p class="counters"><span>{done + 1}<small> of {s.queue.length}</small></span></p>}
    </header>
    {mode === 'survival' ? <Flight run={run} best={best} total={s.queue.length} /> : <div class="steps" aria-hidden="true">{s.queue.map((_, i) => <i class={i < s.results.length ? (s.results[i].ok ? 'ok' : 'bad') : i === done ? 'now' : ''} />)}</div>}

    <div class="stage">
      <section class="ask" key={q.id}>
        <p class="kicker">Question {q.n}{q.star && <Star />}{about(q) && <span>{about(q)}</span>}</p>
        {oral && !fb ? <div class="spoken"><h2 class="sr">The question is read aloud</h2><p>Listen, then answer out loud, as in the interview.</p><button class="btn quiet" onClick={() => setShown(true)}>Show the words</button></div> : <h2>{q.text}</h2>}
        {q.needs > 1 && !fb && !oral && <p class="need">Give {q.needs} answers.</p>}
        {canSpeak && <button class="btn quiet small" onClick={() => read()} title="Alt + R"><Icon n="speaker" size={18} />{oral ? 'Repeat the question' : 'Read aloud'}</button>}
      </section>

      {fb && out && <section class={`verdict ${out.ok ? 'ok' : 'bad'}`} aria-live="polite">
        <p class="call"><span class="mark"><Icon n={out.ok ? 'check' : 'cross'} size={20} /></span><b>{out.ok ? 'Right' : 'Not this time'}</b>{mode === 'survival' && out.ok && best > 0 && run > best && <Tag kind="ok">New best: {run}</Tag>}{mode === 'survival' && !out.ok && over && <span>Run: {run}</span>}</p>
        {out.a && <p class="gave">You answered: <q>{out.a}</q></p>}
        {fb.r.needs > 1 && fb.r.reason !== 'skipped' && <p>You gave {Math.min(fb.r.got, fb.r.needs)} of {fb.r.needs}.</p>}
        {fb.r.hits.length > 0 && <ul class="hits">{fb.r.hits.map(h => <li><Icon n="check" size={16} /><span>{fb.r.needs > 1 ? 'Counted: ' : 'Matched: '}<b>{h.label}</b>{!h.official && !q.office && <small> accepted by this app, not printed by USCIS</small>}{h.spelling?.map(x => <small> spelled “{x.correct}”</small>)}</span></li>)}</ul>}
        {fb.r.verdict === 'unclear' && !out.fixed && <p>The app could not match this to an accepted answer. If an officer would have accepted it, use the button below.</p>}
        {out.fixed && <p>You corrected this. Your score and stats are updated.</p>}
        <Answers q={q} hits={fb.r.hits.map(h => h.label)} />
        <Tip q={q} />
      </section>}
    </div>

    {fb && out ? <footer class="composer after">
      <button class="btn quiet" onClick={() => correct(saved.active[mode]!, fb.i)}>{out.ok ? 'I was wrong' : 'I was right'}</button>
      <button class="btn main" ref={next} onClick={forward}>{over ? 'See results' : 'Next'}<Icon n="next" size={20} /></button>
    </footer> : <form class="composer" onSubmit={e => { e.preventDefault(); submit(); }}>
      {retry && <p class="retry" role="status">Not sure about “{retry.slice(0, 60)}”. Say it another way. It has not been counted.</p>}
      {hint && <p class="retry" role="status">{hint}</p>}
      {mic === 'ask' && <div class="consent" role="dialog" aria-label="About voice answers"><p>This browser turns speech into text on its maker’s servers, so your recording leaves your device. In Chrome that is Google. This app never receives or stores it. Typing stays on your device.</p><div><button type="button" class="btn quiet" onClick={() => setMic('off')}>Keep typing</button><button type="button" class="btn main" onClick={() => { setSetting('voiceOk', true); setMic('off'); void hear(); }}>Use voice</button></div></div>}
      {mic === 'on' && <p class="listening" role="status"><i aria-hidden="true" />Listening. You can fix the text before it counts.</p>}
      <div class="entry">
        <textarea ref={field} rows={1} value={text} onInput={e => setText(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } }} aria-label="Your answer" placeholder={q.needs > 1 && !oral ? `${plural(q.needs, 'answer')}, separated by commas` : 'Your answer'} autocomplete="off" autocapitalize="sentences" spellcheck={false} enterkeyhint="done" maxLength={400} />
        {canListen && <button type="button" class={`round mic ${mic === 'on' ? 'on' : ''}`} aria-label={mic === 'on' ? 'Stop listening' : 'Answer by voice'} title="Alt + M" aria-pressed={mic === 'on'} onClick={() => mic === 'on' ? stopMic() : void hear()}><Icon n={mic === 'on' ? 'stop' : 'mic'} /></button>}
      </div>
      <div class="acts"><button type="button" class="btn quiet" onClick={giveUp}>I don’t know</button><button class="btn main" type="submit">Check answer</button></div>
    </form>}
  </main>;
}

export function Done({ mode, session: s }: Extract<View, { name: 'done' }>) {
  const c = S.count(s), run = S.runLength(s), won = mode === 'survival' && c.wrong === 0 && run === s.queue.length, newBest = mode === 'survival' && run > (s.bestBefore ?? 0) && run > 0, open = !S.ended(s), pass = mode === 'test' && S.passed(s);
  const again = useRef<HTMLButtonElement>(null); useEffect(() => { again.current?.focus({ preventScroll: true }); if (won || pass || newBest) fx.record(); }, []);
  const rows = s.results.map((r, i) => ({ r, i, q: data.questions.find(x => x.id === r.q) })).filter(x => x.q), missed = rows.filter(x => !x.r.ok || x.r.fixed), others = rows.filter(x => x.r.ok && !x.r.fixed);
  const flip = (i: number) => go({ name: 'done', mode, session: correct(s, i) }, true);
  const row = ({ r, i, q }: typeof rows[number]) => <li class="review"><p class="kicker"><Tag kind={r.ok ? 'ok' : 'bad'}><Icon n={r.ok ? 'check' : 'cross'} size={14} />{r.ok ? 'Right' : 'Missed'}</Tag>Question {q!.n}{r.fixed && <span>corrected by you</span>}</p><h3>{q!.text}</h3><p class="gave">{r.a ? <>You answered: <q>{r.a}</q></> : 'You had no answer.'}</p><Answers q={q!} hits={r.hits} />{!r.ok && <Tip q={q!} />}<button class="link" onClick={() => flip(i)}>{r.ok ? 'I was wrong' : 'I was right'}</button></li>;
  return <main class="done">
    <header class={`finish ${pass || won || newBest ? 'win' : ''}`}>
      {mode === 'survival' ? <><p class="kicker">{won ? 'Every question answered' : newBest ? 'New best run' : 'Survival'}</p><p class="big">{run}</p><h1>{won ? 'You reached the edge of the map.' : newBest ? `Further than ever before.${s.bestBefore ? ` Your best was ${s.bestBefore}.` : ''}` : `Your best is ${saved.best}.`}</h1><Flight run={run} best={saved.best} total={s.queue.length} /></>
        : mode === 'test' ? <><p class="kicker">{open ? 'Test reopened' : 'Test finished'}</p><p class="big">{c.right}<small> correct, {c.wrong} wrong</small></p><h1>{open ? 'With your correction, this test is not decided yet.' : pass ? 'You passed.' : 'Not a pass this time.'}</h1><p>{open ? 'Go on where it stopped.' : pass ? `The officer stops at ${s.rules.pass} correct answers. You got there in ${s.results.length} questions.` : `The officer stops at ${s.rules.fail} wrong answers. The questions you missed are below, and Weak spots will bring them back.`}</p></>
        : <><p class="kicker">{MODE[mode]}</p><p class="big">{c.right}<small> of {s.results.length}</small></p><h1>{c.wrong === 0 ? 'Not one missed.' : `${plural(c.wrong, 'question')} to look at again.`}</h1></>}
      <div class="acts"><button class="btn quiet" onClick={() => go({ name: 'home' })}>Home</button><button ref={again} class="btn main" onClick={() => begin(mode, !open, !!s.interview)}>{open ? 'Continue' : mode === 'survival' ? 'Fly again' : mode === 'test' ? 'New test' : 'Another round'}</button></div>
    </header>
    {missed.length > 0 && <section><h2>{missed.some(x => x.r.ok) ? 'Missed or corrected' : 'Missed'}</h2><ul class="reviews">{missed.map(row)}</ul></section>}
    {others.length > 0 && <details class="more"><summary>Answered right ({others.length})</summary><ul class="reviews">{others.map(row)}</ul></details>}
  </main>;
}
