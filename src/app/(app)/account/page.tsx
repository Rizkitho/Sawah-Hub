import { requireProfile } from '@/lib/auth';
import { Flash } from '@/components/Flash';
import { PasswordFields } from '@/components/PasswordFields';
import { changeMyPassword } from './actions';

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile(); const sp = await searchParams;
  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">My account</h1>
      <p className="text-sm text-muted">{p.full_name}</p>
      <Flash ok={sp.ok} error={sp.error} />
      <form action={changeMyPassword} className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <h2 className="font-medium">Change my password</h2>
        <input name="current" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Current password" aria-label="Current password" className="field" />
        <PasswordFields />
        <button className="btn">Change password</button>
      </form>
    </div>
  );
}
