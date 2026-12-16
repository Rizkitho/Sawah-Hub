import { createClient as createPlain } from '@supabase/supabase-js';

/** Checks a new password before it is saved. Returns an error message, or null when it is fine. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password !== password.trim()) return 'Remove the space at the start or end of the password.';
  if (password !== confirm) return 'The two passwords are different. Type the same password twice.';
  return null;
}

/** Signs in with the new password on a throwaway client to prove it works, then signs that session out. */
export async function passwordWorks(email: string, password: string): Promise<boolean> {
  const sb = createPlain(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.session) return false;
  await sb.auth.signOut({ scope: 'local' }); return true;
}
