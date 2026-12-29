import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import preact from '@preact/preset-vite';

/** Lists every built file in the service worker, so the whole app is on the device after the first visit. */
function offline(): Plugin {
  let out = 'dist';
  return { name: 'offline', apply: 'build', configResolved(c) { out = c.build.outDir; }, closeBundle() {
    const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/')).filter(f => f !== 'sw.js' && !f.endsWith('.map') && !f.includes('maskable.svg')).sort();
    const rev = (f: string) => createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 12);
    // The daily answers file is downloaded by the app itself. Leaving its hash out keeps a new day from looking like a new app.
    const list = Object.fromEntries(files.map(f => [f, f === 'data/civics.json' ? 'data' : rev(f)])), src = readFileSync('src/sw.js', 'utf8');
    const version = createHash('sha256').update(JSON.stringify(list) + src).digest('hex').slice(0, 12);
    writeFileSync(join(out, 'sw.js'), src.replace('__FILES__', JSON.stringify(list)).replace('__VERSION__', version));
  } };
}
export default defineConfig({ base: './', plugins: [preact(), offline()], build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } }, test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 90000 } });
