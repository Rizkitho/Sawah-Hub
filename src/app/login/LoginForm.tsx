'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export function LoginForm({ notice }: { notice?: string }) {
  const router = useRouter();
  const [error, setError] = useState(notice ?? '');
  const [busy, setBusy] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    const { error } = await createClient().auth.signInWithPassword({ email: String(f.get('email')).trim().toLowerCase(), password: String(f.get('password')) });
    if (error) { setError('Email or password is incorrect.'); setBusy(false); return; }
    router.replace('/dashboard'); router.refresh();
  }
  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm space-y-3">
      <label className="block text-sm">Email<input name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field mt-1 !bg-white/5 !text-white !border-white/20" /></label>
      <label className="block text-sm">Password<input name="password" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field mt-1 !bg-white/5 !text-white !border-white/20" /></label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button disabled={busy} className="btn w-full">{busy ? 'Signing in…' : 'Sign in'}</button>
      <p className="text-center text-xs text-white/50">Accounts are created by your admin. Forgot your password? Ask them to reset it.</p>
    </form>
  );
}
