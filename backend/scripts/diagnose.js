/**
 * Runs the exact same insert the contact form performs and prints Supabase's real answer.
 *   npm run diagnose
 * It inserts ONE test row (subject "diagnose test"); delete it afterwards in Table Editor.
 * Never prints the key.
 */
import { loadConfig } from '../src/config.js';
import { createSupabase } from '../src/supabase.js';

const config = loadConfig();
console.log('SUPABASE_URL      :', config.supabaseUrl || '(missing)');
console.log('Publishable key   :', config.supabaseKey ? `set (${config.supabaseKey.length} chars, starts "${config.supabaseKey.slice(0, 15)}")` : '(missing)');

if (!config.supabaseConfigured) {
  console.log('\nRESULT: .env is incomplete:');
  config.problems.forEach((p) => console.log('  -', p));
  process.exit(2);
}

try {
  const r = await fetch(`${config.supabaseUrl}/auth/v1/health`, {
    headers: { apikey: config.supabaseKey },
    signal: AbortSignal.timeout(10000)
  });
  console.log(`Project reachable : HTTP ${r.status}${r.ok ? ' (key accepted)' : ' (key or URL is wrong)'}`);
} catch (e) {
  console.log('Project reachable : NO ->', e.cause?.code || e.name, '\n  Check internet/VPN/firewall and that the URL is exactly right.');
  process.exit(1);
}

const supabase = createSupabase(config);
const { error } = await supabase
  .from('contact_messages')
  .insert({ email: 'diagnose@example.com', subject: 'diagnose test', message: 'diagnose test message' });

if (!error) {
  console.log('\nRESULT: SUCCESS. The insert worked. Delete the "diagnose test" row in Table Editor.');
  process.exit(0);
}

console.log('\nRESULT: FAILED');
console.log('  code   :', error.code);
console.log('  message:', error.message);
if (error.hint) console.log('  hint   :', error.hint);

const fixes = {
  PGRST205: 'Table contact_messages does not exist in THIS project. Run supabase/RUN-THIS-IN-SUPABASE.sql in this project\'s SQL Editor.',
  '42P01': 'Table contact_messages does not exist. Run supabase/RUN-THIS-IN-SUPABASE.sql.',
  '42501': 'Permission denied. Re-run the WHOLE SQL file (it contains the grant and the policy).',
  PGRST301: 'Key rejected. Copy the Publishable key from the SAME project as SUPABASE_URL.',
  PGRST302: 'Key rejected. Copy the Publishable key from the SAME project as SUPABASE_URL.'
};
if (fixes[error.code]) console.log('\nFIX:', fixes[error.code]);
else if (/invalid api key|jwt|apikey/i.test(error.message || '')) console.log('\nFIX: The key does not belong to this project URL. Copy both from the same project.');
process.exit(1);
