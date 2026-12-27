import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.ts';

export function hasSupabaseDetectionsConfig(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
}

let client: ReturnType<typeof createClient> | null = null;

export function getSupabaseAdmin() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error('Supabase detection storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in api/.env.');
  }
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return client;
}
