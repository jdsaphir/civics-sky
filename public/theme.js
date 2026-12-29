// Sets the theme before the first paint, so there is no flash.
try { var t = (JSON.parse(localStorage.getItem('civics-sky') || '{}').settings || {}).theme || 'system'; document.documentElement.dataset.theme = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; } catch (e) { document.documentElement.dataset.theme = 'dark'; }
