import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { createInquiry } from '../actions';

export default async function NewInquiry({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: inquiries need your Supabase connection." />;
  const sp = await searchParams;
  return (
    <div className="max-w-2xl space-y-4"><h1 className="text-2xl font-semibold">New inquiry</h1><Flash error={sp.error} />
      <form action={createInquiry} className="space-y-4 rounded-lg border border-line bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Type<select name="kind" className="field mt-1" defaultValue="problem"><option value="problem">Problem to report</option><option value="question">Question to ask</option></select></label>
          <label className="text-sm">Send to<select name="audience" className="field mt-1" defaultValue="team_leader"><option value="team_leader">My team leader</option><option value="management">Management</option></select></label></div>
        <label className="block text-sm">Subject<input name="subject" required minLength={3} maxLength={200} className="field mt-1" /></label>
        <label className="block text-sm">Details<textarea name="body" required rows={6} className="field mt-1" placeholder="What happened, or what do you need to know? Include case numbers if relevant." /></label>
        <div className="flex gap-2"><button className="btn">Send</button><Link href="/inquiries" className="btn-quiet">Cancel</Link></div>
      </form></div>
  );
}
