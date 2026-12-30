import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Always load backend/.env no matter where the process was started from.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

function isValidSupabaseUrl(value) {
  try {
    const u = new URL(value);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return u.protocol === 'https:' || (local && u.protocol === 'http:');
  } catch {
    return false;
  }
}

/**
 * Reads and validates configuration.
 * Returns variable NAMES that are missing/invalid, never their values.
 */
export function loadConfig(env = process.env) {
  const supabaseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseKey = (env.SUPABASE_PUBLISHABLE_KEY || '').trim();

  const problems = [];
  if (!supabaseUrl) problems.push('SUPABASE_URL is missing');
  else if (!isValidSupabaseUrl(supabaseUrl)) problems.push('SUPABASE_URL is not a valid https URL');
  if (!supabaseKey) problems.push('SUPABASE_PUBLISHABLE_KEY is missing');

  const port = Number.parseInt(env.PORT || '3000', 10);

  return {
    supabaseUrl,
    supabaseKey,
    problems,
    supabaseConfigured: problems.length === 0,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 3000,
    isProd: env.NODE_ENV === 'production',
    trustProxy: env.TRUST_PROXY === '1',
    allowedOrigins: (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  };
}
