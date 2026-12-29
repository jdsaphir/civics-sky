import { Component, render, type ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './style.css';
import { freshData, language, localData } from './data';
import { data, exportAll, go, noticeChanges, saved, toast, today, useApp, useData, view } from './store';
import { Browse, Home, Progress, Settings, Setup } from './screens';
import { Done, Play } from './play';
import { Backdrop } from './sky';
import { Icon } from './icons';
import { begin } from './store';

let waiting: ServiceWorker | null = null, redraw = () => {};
let lastTry = 0, lastDay = today();
async function refresh(force = false): Promise<string> {
  if (!force && Date.now() - lastTry < 30 * 60000) return '';
  lastTry = Date.now(); if (!navigator.onLine) return 'You are offline. The answers on this device still work.';
  const d = await freshData(data); if (d) { useData(d); return 'Questions and answers updated.'; }
  return 'You have the newest answers this device could get.';
}
const applyUpdate = () => waiting?.postMessage('activate');
function serviceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  let had = !!navigator.serviceWorker.controller, reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) { had = true; return; } if (!reloaded) { reloaded = true; location.reload(); } });
  void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    const found = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) { waiting = w; redraw(); } };
    found(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') found(w); }); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (view.name !== 'play') applyUpdate(); } else void reg.update().catch(() => {}); });
  }).catch(() => {});
}

const TABS = [['home', 'home', 'Home'], ['browse', 'book', 'Browse'], ['progress', 'chart', 'Progress'], ['settings', 'gear', 'Settings']] as const;
function App() {
  useApp(); const [, set] = useState(0); redraw = () => set(n => n + 1);
  const { theme, motion } = saved.settings;
  useEffect(() => { const r = document.documentElement, mq = matchMedia('(prefers-color-scheme: dark)'), apply = () => { const dark = theme === 'dark' || (theme === 'system' && mq.matches); r.dataset.theme = dark ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0A1128' : '#FAFBFE'); }; apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply); }, [theme]);
  useEffect(() => { document.documentElement.dataset.motion = motion; }, [motion]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (view.name !== 'home' || e.altKey || e.ctrlKey || e.metaKey) return; const m = ({ 1: 'test', 2: 'practice', 3: 'survival', 4: 'weak' } as const)[e.key as '1']; if (m) { e.preventDefault(); begin(m); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const v = saved.home ? view : { name: 'setup' as const }, tabs = !['play', 'setup'].includes(v.name);
  return <div class={`app ${tabs ? 'tabs' : ''}`}><Backdrop />
    {v.name === 'setup' ? <Setup /> : v.name === 'play' ? <Play key={v.mode + saved.active[v.mode]?.id} mode={v.mode} /> : v.name === 'done' ? <Done {...v} /> : v.name === 'browse' ? <Browse key={v.section ?? ''} section={v.section} filter={v.filter} /> : v.name === 'progress' ? <Progress /> : v.name === 'settings' ? <Settings refresh={() => refresh(true)} /> : <Home update={waiting ? applyUpdate : null} />}
    {tabs && <nav aria-label="Main">{TABS.map(([n, i, t]) => <button aria-current={v.name === n ? 'page' : undefined} onClick={() => go({ name: n })}><Icon n={i} /><span>{t}</span></button>)}</nav>}
    <div class="toast" role="status" aria-live="polite">{toast && <p key={toast.id}>{toast.text}</p>}</div>
  </div>;
}
/** If a screen ever fails, progress can still be saved and the app reopened. */
class Guard extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <main class="setup"><h1>Something went wrong</h1><p>Your progress is safe on this device.</p><button class="btn main wide" onClick={() => location.replace(location.pathname)}>Open again</button><button class="btn quiet wide" onClick={() => navigator.clipboard?.writeText(exportAll())}>Copy my progress</button></main> : this.props.children; }
}
async function run() {
  const root = document.getElementById('app')!;
  try { const [d] = await Promise.all([localData(), language()]); useData(d); } catch (e) { root.textContent = e instanceof Error ? e.message : 'The app could not start.'; root.className = 'failed'; return; }
  history.replaceState('home', '', location.pathname);
  const m = new URLSearchParams(location.search).get('play'); render(<Guard><App /></Guard>, root);
  if (saved.home && (m === 'practice' || m === 'survival' || m === 'test' || m === 'weak')) begin(m);
  void refresh(true); serviceWorker();
  addEventListener('online', () => void refresh(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (today() !== lastDay) { lastDay = today(); if (saved.home) noticeChanges(); redraw(); } void refresh(); });
  // Phones without resizes-content support: keep the answer field above the keyboard.
  const vv = visualViewport, fit = () => document.documentElement.style.setProperty('--vh', `${Math.round(vv!.height)}px`); if (vv) { fit(); vv.addEventListener('resize', fit); }
}
void run();
