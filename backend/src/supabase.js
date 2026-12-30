import { createClient } from '@supabase/supabase-js';

/**
 * Creates the server-side Supabase client using the PUBLISHABLE key.
 * Access is limited by Row Level Security in the database, so a leaked key
 * cannot read or change anything beyond what the policies allow.
 * Returns null when not configured so the rest of the app still starts.
 */
export function createSupabase(config) {
  if (!config.supabaseConfigured) return null;

  return createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': 'portfolio-backend' } }
  });
}

/**
 * Admin adapter. Signs an admin in with email + password (Supabase Auth) and
 * creates per-request clients that act AS that user, so Row Level Security
 * decides what they may see. Uses only the publishable key.
 */
export function createAdminAdapter(config) {
  if (!config.supabaseConfigured) return null;
  const authOpts = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

  return {
    async login(email, password) {
      const client = createClient(config.supabaseUrl, config.supabaseKey, { auth: authOpts });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data?.session) return null;
      return {
        token: data.session.access_token,
        expiresIn: data.session.expires_in,
        email: data.user?.email || email
      };
    },
    /** Email of the user a token belongs to (null if the token is invalid/expired). */
    async getUser(token) {
      const client = createClient(config.supabaseUrl, config.supabaseKey, { auth: authOpts });
      const { data, error } = await client.auth.getUser(token);
      return error ? null : data?.user?.email || null;
    },
    /** Changes the password of the user the token belongs to (Supabase Auth REST API). */
    async changePassword(token, password) {
      try {
        const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
          method: 'PUT',
          headers: {
            apikey: config.supabaseKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ password }),
          signal: AbortSignal.timeout(10000)
        });
        return { ok: res.ok, weak: res.status === 422 };
      } catch {
        return { ok: false, weak: false };
      }
    },
    forToken(token) {
      return createClient(config.supabaseUrl, config.supabaseKey, {
        auth: authOpts,
        global: { headers: { Authorization: `Bearer ${token}` } }
      });
    }
  };
}
