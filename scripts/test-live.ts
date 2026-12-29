/** Checks the freshly built data file: every official answer and every current official must be accepted. */
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx vitest run tests/official- tests/everyone-', { shell: true, stdio: 'inherit', env: { ...process.env, CIVICS_DATA: 'public/data/civics.json' } });
process.exit(r.status ?? 1);
