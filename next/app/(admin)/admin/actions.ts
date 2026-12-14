'use server';
import { updateTag } from 'next/cache';
import { createClient } from '@supabase/supabase-js';

// Called by the admin page after each save. Verifies the caller really is an admin (the database decides), then expires the site cache.
export async function refreshSite(accessToken: string): Promise<{ ok: boolean; error?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || !accessToken) return { ok: false, error: 'not signed in' };
  const sb = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${accessToken}` } } });
  const { data, error } = await sb.rpc('is_admin');
  if (error || data !== true) return { ok: false, error: 'not allowed' };
  updateTag('site');
  return { ok: true };
}
