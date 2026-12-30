// Minimal cross-platform lint: syntax-checks every backend and frontend JS file.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.resolve(backend, '..');

const dirs = ['src', 'scripts', 'test'].map((d) => path.join(backend, d));
dirs.push(path.join(site, 'js'));

let bad = 0;
let count = 0;
for (const dir of dirs) {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const full = path.join(dir, f);
    const r = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8' });
    count++;
    if (r.status !== 0) {
      bad++;
      console.error(`SYNTAX ERROR in ${path.relative(site, full)}\n${r.stderr}`);
    }
  }
}
console.log(bad ? `Lint failed: ${bad} file(s) with errors.` : `Lint passed: ${count} files OK.`);
process.exit(bad ? 1 : 0);
