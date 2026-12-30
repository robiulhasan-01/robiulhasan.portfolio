/**
 * Safe backend-side connectivity check.
 *   npm run check:supabase
 * Prints PASS / FAIL / NOT VERIFIED honestly. Never prints key values.
 */
import { loadConfig } from '../src/config.js';
import { createSupabase } from '../src/supabase.js';

const config = loadConfig();

if (!config.supabaseConfigured) {
  console.log('NOT VERIFIED: configuration is incomplete.');
  config.problems.forEach((p) => console.log(`  - ${p}`));
  console.log('Fill in backend/.env (see .env.example) and run this again.');
  process.exit(2);
}

let failed = false;
const report = (ok, label, detail = '') => {
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` (${detail})` : ''}`);
};

// 1) Is the project reachable and is the key accepted?
try {
  const res = await fetch(`${config.supabaseUrl}/auth/v1/health`, {
    headers: { apikey: config.supabaseKey },
    signal: AbortSignal.timeout(10000)
  });
  report(res.ok, 'Supabase Auth endpoint reachable with the publishable key', `HTTP ${res.status}`);
} catch (e) {
  report(false, 'Supabase project reachable', e.name === 'TimeoutError' ? 'timeout' : 'network error');
}

// 2) Does each table exist, and is it unreadable by the public key (RLS)?
const supabase = createSupabase(config);
for (const table of ['contact_messages']) {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
  if (error) {
    const missing = error.code === 'PGRST205' || error.code === '42P01';
    report(
      false,
      missing ? `Table public.${table} exists (run supabase/RUN-THIS-IN-SUPABASE.sql first)` : `Query public.${table}`,
      `code ${error.code || 'unknown'}`
    );
  } else {
    report(true, `Table public.${table} exists`);
    report(count === 0 || count === null, `Public key cannot read ${table} rows (RLS is protecting data)`, `visible rows: ${count ?? 0}`);
  }
}

console.log(failed ? '\nResult: FAILED' : '\nResult: ALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
