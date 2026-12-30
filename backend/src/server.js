import { loadConfig } from './config.js';
import { createSupabase, createAdminAdapter } from './supabase.js';
import { createApp } from './app.js';

const config = loadConfig();
const supabase = createSupabase(config);
const admin = createAdminAdapter(config);

if (!config.supabaseConfigured) {
  console.warn('[config] Supabase is NOT configured. Newsletter signups will return 503.');
  config.problems.forEach((p) => console.warn(`[config] - ${p}`));
}

const app = createApp({
  supabase,
  admin,
  allowedOrigins: config.allowedOrigins,
  allowLocalDevOrigins: !config.isProd,
  trustProxy: config.trustProxy
});

app.listen(config.port, () => {
  console.log(`Portfolio running at http://localhost:${config.port}`);
});
