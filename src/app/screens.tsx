import { useMemo, useRef, useState } from 'preact/hooks';
import { AWARDS, levelOf, mastery, pace, readiness, streak, type Mode } from '../core/progress';
import * as S from '../core/session';
import { seatKeys } from '../core/officials';
import { begin, commit, data, exportAll, go, importAll, pool, residence, resetStats, saved, setHome, setSetting, today, totals, say } from './store';
import { Answers, Choice, Officials, PlacePicker, Ring, Star, Switch, Tag, Tip, day, plural, shortName } from './parts';
import { Constellation, figure } from './sky';
import { Icon } from './icons';
import { canListen, canSpeak } from './voice';

export function Setup() {
  const [v, set] = useState<{ state: string; district: number | null }>({ state: '', district: null }), [sure, setSure] = useState(false);
  return <main class="setup"><p class="brand">Civics Sky</p><h1>Where do you live?</h1><p>Four of the test questions ask about your own senators, representative, governor and state capital. This stays on your device.</p>
    <PlacePicker value={v} set={(n, ok) => { set(n); setSure(ok); }} />
    <button class="btn main wide" disabled={!v.state || !sure} onClick={() => { setHome(v.state, v.district); go({ name: 'home' }, true); void navigator.storage?.persist?.(); }}>Start</button>
    <p class="note">You can change this at any time in Settings.</p></main>;
}

function Modes() {
  const act = (m: Mode) => { const s = saved.active[m]; return s && !S.ended(s) && s.results.length > 0 ? s : undefined; }, t = act('test');
  const row = (m: Mode, icon: string, name: string, text: string) => { const s = act(m); return <li><button class="mode" onClick={() => begin(m)}><Icon n={icon} size={26} /><span><b>{name}</b><small>{s ? (m === 'survival' ? `Go on from ${S.runLength(s)}` : `Go on from question ${s.results.length + 1}`) : text}</small></span><Icon n="next" size={20} /></button>{s && <button class="link fresh" onClick={() => begin(m, true)}>Start over</button>}</li>; };
  const weak = data.questions.filter(q => { const s = totals().q[q.id]; return s && s.last && s.due <= Date.now(); }).length;
  return <section class="modes" aria-label="Play">
    <div class="testcard"><div><h2>Take a test</h2><p>{t ? `In progress: ${S.count(t).right} correct, ${S.count(t).wrong} wrong.` : `Up to ${data.test.ask} questions. ${data.test.pass} correct to pass, ${data.test.fail} wrong ends it.`}</p></div>
      <div class="acts"><button class="btn light" onClick={() => begin('test')}>{t ? 'Go on' : 'Start test'}</button>{t ? <button class="btn line" onClick={() => begin('test', true)}>Start over</button> : canSpeak && canListen && <button class="btn line" onClick={() => begin('test', true, true)}><Icon n="mic" size={18} />Interview style</button>}</div></div>
    <ul>{row('practice', 'cards', 'Practice', `${S.PRACTICE_SIZE} random questions`)}{row('survival', 'ship', 'Survival', saved.best ? `Best run: ${saved.best}. Last: ${saved.lastRun}` : 'One miss ends the run')}{row('weak', 'target', 'Weak spots', weak ? `${plural(weak, 'question')} ready to review` : 'Misses, new ones and old ones')}</ul>
  </section>;
}
const age = () => Math.floor((Date.now() - Date.parse(data.checkedAt)) / 86400000);

export function Home({ update }: { update: (() => void) | null }) {
  const T = totals(), st = streak(T.days, Date.now()), qs = data.questions, lit = qs.filter(q => mastery(T.q[q.id]) === 'mastered').length, goal = saved.settings.goal;
  const news = saved.changed.filter(c => !c.seen), p = saved.settings.interview ? pace(pool(), T, saved.settings.interview, Date.now()) : null;
  const moved = residence().district !== null && saved.home && Date.now() - Date.parse(saved.home.at) > 180 * 86400000;
  return <main class="home">
    <header class="top"><h1 class="brand">Civics Sky</h1><p class="today"><Ring value={st.today} max={goal} size={36} /><span><b>{st.today} of {goal}</b><small>{st.current > 1 ? `${st.current} days in a row` : 'today'}</small></span></p></header>
    {update && <div class="card notice"><p>A new version of the app is ready.</p><button class="btn quiet" onClick={update}>Update now</button></div>}
    {news.length > 0 && <section class="card changed"><h2>What changed</h2><ul>{news.slice(0, 4).map(c => { const q = qs.find(x => x.id === c.q); return q && <li><p>{q.text}</p><p class="swap">{c.old && <><s><span class="sr">Old answer: </span>{c.old}</s> </>}<b><span class="sr">New answer: </span>{c.new || 'Vacant'}</b></p></li>; })}</ul>{news.length > 4 && <p class="note">And {news.length - 4} more, under Browse.</p>}<p class="note">These questions are back in practice. Your past results are kept.</p><button class="btn quiet" onClick={() => commit({ changed: saved.changed.map(c => ({ ...c, seen: true })) })}>Got it</button></section>}
    {age() > 7 && <div class="card notice warn"><Icon n="clock" /><p>Answers were last checked {age()} days ago. Connect to the internet to refresh them. Officials may have changed.</p></div>}
    {moved && <div class="card notice"><p>District lines may have moved since you chose yours.</p><button class="btn quiet" onClick={() => go({ name: 'settings' })}>Check</button></div>}
    <section class="sky" aria-label="Your sky"><div class="count"><b>{lit}</b><span>of {qs.length} stars lit</span></div>
      <ul>{data.sections.map((s, i) => { const l = qs.filter(q => q.section === s.id), n = l.filter(q => mastery(T.q[q.id]) === 'mastered').length; return <li><button onClick={() => go({ name: 'browse', section: s.id })} aria-label={`${s.name}: ${n} of ${l.length} mastered. Open the questions.`}><Constellation index={i} questions={l} totals={T} /><span>{shortName(s).split(' and ')[0]}</span><small>{n}/{l.length}</small></button></li>; })}</ul></section>
    <Modes />
    {p && <section class="card interview"><Icon n="flag" /><p><b>{p.days === 0 ? 'Your interview is today.' : `${plural(p.days, 'day')} until your interview.`}</b> {p.days > 0 ? `About ${p.perDay} answers a day lights the whole sky in time.` : 'You have done the work. Good luck.'}</p></section>}
    <p class="note foot">Answers checked on {day(data.checkedAt)}</p>
  </main>;
}

type Filter = 'all' | 'new' | 'missed' | 'changed' | 'mastered';
export function Browse({ section = '', filter = 'all' }: { section?: string; filter?: string }) {
  const [text, setText] = useState(''), [sec, setSec] = useState(section), [f, setF] = useState(filter as Filter), [sort, setSort] = useState('n'), T = totals(), k = residence();
  const changedIds = useMemo(() => new Set([...saved.changed.map(c => c.q), ...data.changes.filter(c => Date.now() - Date.parse(c.at) < 90 * 86400000).flatMap(c => c.kind !== 'official' ? c.questions : data.questions.filter(q => c.questions.includes(q.id) && c.seat && seatKeys(q, k, data).includes(c.seat)).map(q => q.id))]), [data, k.state, k.district]);
  const rate = (id: string) => { const s = T.q[id]; return s && s.right + s.wrong ? s.right / (s.right + s.wrong) : 2; };
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const list = data.questions.filter(q => (!sec || q.section === sec) && words.every(w => `${q.n} ${q.text} ${q.answers.map(a => a.text).join(' ')}`.toLowerCase().includes(w)) && (f === 'all' || (f === 'new' ? !T.q[q.id]?.last : f === 'missed' ? (T.q[q.id]?.wrong ?? 0) >= 2 && rate(q.id) < .75 : f === 'changed' ? changedIds.has(q.id) : mastery(T.q[q.id]) === 'mastered')));
  if (sort === 'low') list.sort((a, b) => rate(a.id) - rate(b.id) || a.n - b.n); if (sort === 'high') list.sort((a, b) => (rate(b.id) > 1 ? -1 : rate(b.id)) - (rate(a.id) > 1 ? -1 : rate(a.id)) || a.n - b.n);
  const F: [Filter, string][] = [['all', 'All'], ['new', 'Never seen'], ['missed', 'Often missed'], ['changed', 'Changed recently'], ['mastered', 'Mastered']];
  return <main class="browse"><h1>Browse</h1>
    <label class="search"><Icon n="search" /><input type="search" value={text} onInput={e => setText(e.currentTarget.value)} placeholder="Search questions and answers" aria-label="Search questions and answers" /></label>
    <div class="chips" role="group" aria-label="Filter">{F.map(([v, t]) => <button class={f === v ? 'on' : ''} aria-pressed={f === v} onClick={() => setF(v)}>{t}</button>)}</div>
    <div class="selects"><label class="field"><span>Section</span><select value={sec} onChange={e => setSec(e.currentTarget.value)}><option value="">All sections</option>{data.sections.map(s => <option value={s.id}>{shortName(s)}</option>)}</select></label>
      <label class="field"><span>Order</span><select value={sort} onChange={e => setSort(e.currentTarget.value)}><option value="n">USCIS order</option><option value="low">Lowest success first</option><option value="high">Highest success first</option></select></label></div>
    <p class="note" role="status">{plural(list.length, 'question')}</p>
    <ul class="qlist">{list.map(q => { const s = T.q[q.id], m = mastery(s); return <li key={q.id}><details><summary><span class="num">{q.n}</span><span class="qt">{q.text}{q.star && <Star />}<small>{s && s.right + s.wrong ? <><Icon n="check" size={13} /><span class="sr">right </span>{s.right} <Icon n="cross" size={13} /><span class="sr">wrong </span>{s.wrong}{m === 'mastered' ? ', mastered' : ''}</> : 'Never seen'}{changedIds.has(q.id) && ', changed recently'}</small></span></summary><Answers q={q} /><Tip q={q} /></details></li>; })}</ul>
    {!list.length && <p class="empty">{f === 'missed' ? 'Nothing here. Questions you miss at least twice will show up.' : f === 'changed' ? 'No answers have changed lately.' : 'No question matches.'}</p>}
    <p class="note">* USCIS marks 20 questions for applicants who are 65 or older and have been permanent residents for 20 years or more.</p>
  </main>;
}

export function Progress() {
  const T = totals(), now = Date.now(), L = levelOf(T.xp), st = streak(T.days, now), R = readiness(pool(), T, data.test, now), qs = data.questions, answered = Object.values(T.q).reduce((a, s) => a + s.right + s.wrong, 0), right = Object.values(T.q).reduce((a, s) => a + s.right, 0);
  const week = Array.from({ length: 14 }, (_, i) => { const d = new Date(now - (13 - i) * 86400000), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { k, n: T.days[k] ?? 0, w: d.toLocaleDateString('en-US', { weekday: 'narrow' }) }; }), top = Math.max(saved.settings.goal, ...week.map(w => w.n));
  const unlit = qs.filter(q => mastery(T.q[q.id]) !== 'mastered').length;
  return <main class="progress"><h1>Progress</h1>
    <section class="card ready"><h2>Ready for the real test?</h2>{R ? <><p class="big">{R.percent}%<small>estimated chance to pass today</small></p><p>The app guesses, for each question, how likely you are to know it: recent answers count most, and questions you have not seen count as mostly unknown. Then it works out how often that would give {data.test.pass} correct out of {data.test.ask}. {plural(unlit, 'question')} not mastered yet. This is an estimate, not a promise.</p></> : <p>Answer {data.test.ask - answered} more {data.test.ask - answered === 1 ? 'question' : 'questions'} and the app can start to estimate your chance of passing.</p>}</section>
    <section class="card level"><div><h2>Level {L.level}</h2><p>{L.need - L.into} points to level {L.level + 1}</p><progress value={L.into} max={L.need} aria-label={`Level ${L.level}`} /></div><dl><div><dt>Answers</dt><dd>{answered}</dd></div><div><dt>Right</dt><dd>{answered ? Math.round(right / answered * 100) : 0}%</dd></div><div><dt>Best run</dt><dd>{saved.best}</dd></div></dl></section>
    <section class="card"><h2>{st.current > 1 ? `${st.current} days in a row` : 'Your days'}</h2><p class="note">{st.resting ? 'A day or two off does not end it. ' : ''}{st.best > 1 ? `Longest: ${st.best} days.` : 'A day counts as soon as you answer one question. A day or two off does not end it.'}</p>
      <div class="week" role="img" aria-label={`Answers in the last 14 days: ${week.map(w => w.n).join(', ')}`}>{week.map(w => <div><i class={w.n >= saved.settings.goal ? 'met' : ''} style={{ height: `${w.n ? Math.max(6, w.n / top * 72) : 2}px` }} /><span>{w.w}</span></div>)}</div></section>
    <section><h2>Sections</h2><ul class="sections">{data.sections.map((s, i) => { const l = qs.filter(q => q.section === s.id), n = l.filter(q => mastery(T.q[q.id]) === 'mastered').length, h = l.filter(q => mastery(T.q[q.id]) === 'learning').length; return <li><button onClick={() => go({ name: 'browse', section: s.id })}><Constellation index={i} questions={l} totals={T} /><span><b>{shortName(s)}</b><small>{figure(i).name}. {n} mastered, {h} learning, {l.length - n - h} new</small><span class="bar" aria-hidden="true"><i class="m" style={{ width: `${n / l.length * 100}%` }} /><i class="h" style={{ width: `${h / l.length * 100}%` }} /></span></span></button></li>; })}</ul></section>
    <section><h2>Tests</h2>{saved.tests.length ? <ul class="tests">{[...saved.tests].reverse().slice(0, 30).map(t => <li><Tag kind={t.passed ? 'ok' : 'bad'}><Icon n={t.passed ? 'check' : 'cross'} size={14} />{t.passed ? 'Passed' : 'Not passed'}</Tag><span>{t.right} correct, {t.wrong} wrong</span><small>{day(new Date(t.t).toISOString(), false)}</small></li>)}</ul> : <p class="empty">Your finished tests will be listed here.</p>}</section>
    <section><h2>Achievements</h2><ul class="awards">{AWARDS.map(a => <li class={saved.awards[a.id] ? 'got' : ''}><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" /><path d="M20 8 23.400 16.600 32 20 23.400 23.400 20 32 16.600 23.400 8 20 16.600 16.600Z" /></svg><span><b>{a.name}</b><small>{a.how}{saved.awards[a.id] ? '. Done.' : ''}</small></span></li>)}</ul></section>
  </main>;
}

export function Settings({ refresh }: { refresh: () => Promise<string> }) {
  const s = saved.settings, [busy, setBusy] = useState(''), [sureReset, setSure] = useState(false), file = useRef<HTMLInputElement>(null);
  const save = (name: string, text: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return <main class="settings"><h1>Settings</h1>
    <section class="card"><h2>Where you live</h2><PlacePicker value={{ state: residence().state, district: residence().district }} set={v => setHome(v.state, v.district)} /><Officials /></section>
    <section class="card"><h2>Look and sound</h2>
      <Choice label="Theme" value={s.theme} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} set={v => setSetting('theme', v)} />
      <Switch label="Less motion" hint="Follows your device unless you turn it on here" on={s.motion === 'less'} set={v => setSetting('motion', v ? 'less' : 'system')} />
      <Switch label="Sounds" on={s.sound} set={v => setSetting('sound', v)} /><Switch label="Vibration" on={s.vibration} set={v => setSetting('vibration', v)} />
      {canSpeak && <Switch label="Read questions aloud" hint="Every question, without tapping" on={s.autoRead} set={v => setSetting('autoRead', v)} />}
      {canListen && <Switch label="Voice answers" hint="Unless your browser can do it on the device, the recording goes to the browser’s maker (Google, in Chrome). This app never receives it." on={s.voiceOk} set={v => setSetting('voiceOk', v)} />}</section>
    <section class="card"><h2>Pace</h2>
      <label class="field"><span>Answers a day</span><select value={s.goal} onChange={e => setSetting('goal', +e.currentTarget.value)}>{[5, 10, 20, 30, 50, 80].map(n => <option value={n}>{n}</option>)}</select></label>
      <label class="field"><span>Interview date (optional)</span><input type="date" value={s.interview} min={today()} onChange={e => setSetting('interview', e.currentTarget.value)} /></label></section>
    <section class="card"><h2>Questions and answers</h2><p>{data.test.name.includes('2025') ? data.test.name : `${data.test.id} version`}, {data.test.bank} questions. Answers checked on {day(data.checkedAt)}.</p>
      <button class="btn quiet" disabled={!!busy} onClick={async () => { setBusy('Checking…'); say(await refresh()); setBusy(''); }}>{busy || 'Check for updates now'}</button>
      <p class="note">Official questions and answers: USCIS. Officials: USCIS, Congress, the White House, the Supreme Court, state records and public lists. A new name is shown only when two sources agree. This app is not made or approved by USCIS.</p></section>
    <section class="card"><h2>Answers you corrected</h2>{saved.corrections.length ? <><ul class="fixes">{[...saved.corrections].reverse().map(c => <li><p>{c.question}</p><p><q>{c.a || 'no answer'}</q> changed to {c.now}</p></li>)}</ul><button class="btn quiet" onClick={() => save(`civics-sky-corrections-${today()}.json`, JSON.stringify(saved.corrections, null, 1))}>Export corrections</button></> : <p class="note">When you use “I was right” or “I was wrong”, it is listed here.</p>}</section>
    <section class="card"><h2>Your progress</h2><p>Everything is stored only in this browser. Export a copy before you change phones.</p><div class="acts"><button class="btn quiet" onClick={() => save(`civics-sky-${today()}.json`, exportAll())}>Export</button><button class="btn quiet" onClick={() => file.current?.click()}>Import</button></div>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (!f) return; const err = importAll(await f.text()); say(err ?? 'Progress imported.'); if (!err && !saved.home) go({ name: 'setup' }); }} />
      {sureReset ? <div class="confirm" role="alertdialog" aria-label="Reset stats"><p>This deletes all results, runs, tests and achievements on this device. It cannot be undone.</p><div class="acts"><button class="btn quiet" onClick={() => setSure(false)}>Keep them</button><button class="btn danger" onClick={() => { resetStats(); setSure(false); say('Stats are reset.'); }}>Delete stats</button></div></div> : <button class="link danger" onClick={() => setSure(true)}>Reset stats</button>}</section>
  </main>;
}
