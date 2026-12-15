'use server';
import { hasSupabase } from '@/lib/supabase/env';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
export async function signOut() {
  if (!hasSupabase()) redirect('/dashboard');
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
