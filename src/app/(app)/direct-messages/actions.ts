'use server';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export async function openDm(fd: FormData) {
  await requireProfile();
  const other = String(fd.get('user') ?? '');
  if (!other) redirect('/direct-messages');
  const { data, error } = await (await createClient()).rpc('get_or_create_dm', { p_other: other });
  if (error) redirect(`/direct-messages?error=${encodeURIComponent(error.message)}`);
  redirect(`/direct-messages/${data}`);
}
