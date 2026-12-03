import { createClient, SupabaseClient } from '@supabase/supabase-js';

const STORAGE_URL_KEY = 'planos_supabase_url';
const STORAGE_ANON_KEY = 'planos_supabase_key';
const STORAGE_LOCAL_TRACKER_KEY = 'planos_local_tracker_url';

export function getSupabaseConfig() {
  return {
    url:
      localStorage.getItem(STORAGE_URL_KEY) ||
      import.meta.env.VITE_SUPABASE_URL ||
      '',
    key:
      localStorage.getItem(STORAGE_ANON_KEY) ||
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      '',
    localTrackerUrl:
      localStorage.getItem(STORAGE_LOCAL_TRACKER_KEY) || 'http://localhost:8765',
  };
}

export function saveSupabaseConfig(url: string, key: string, localTrackerUrl: string) {
  localStorage.setItem(STORAGE_URL_KEY, url.trim().replace(/\/$/, ''));
  localStorage.setItem(STORAGE_ANON_KEY, key.trim());
  localStorage.setItem(STORAGE_LOCAL_TRACKER_KEY, localTrackerUrl.trim().replace(/\/$/, ''));
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, key } = getSupabaseConfig();
  if (!url || !key || !url.startsWith('http')) return null;
  return createClient(url, key);
}
