'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { isLang } from '@/lib/i18n';

export async function setLang(lang: string) {
  if (!isLang(lang)) return;
  (await cookies()).set('lang', lang, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  revalidatePath('/', 'layout');
}
// Clock in / out go through database functions that pick the shift and record punctuality.
export async function clockIn(): Promise<string | null> {
  await requireProfile();
  const { error } = await (await createClient()).rpc('clock_in');
  revalidatePath('/', 'layout'); return error ? error.message : null;
}
export async function clockOut(): Promise<string | null> {
  await requireProfile();
  const { error } = await (await createClient()).rpc('clock_out');
  revalidatePath('/', 'layout'); return error ? error.message : null;
}
