import { requireProfile } from '@/lib/auth';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { DmSidebar } from './DmSidebar';

export default async function DirectMessages({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: direct messages need your Supabase connection." />;
  const sp = await searchParams;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Direct messages</h1><Flash error={sp.error} />
      <div className="flex flex-col gap-4 md:flex-row"><DmSidebar myId={p.id} admin={p.role === 'admin'} />
        <div className="flex-1 rounded-lg border border-line bg-surface p-6 text-sm text-muted">Pick a conversation, or choose a person to start a private message. Only you and the other person can read your messages.</div></div>
    </div>
  );
}
