import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { DmReview } from './DmReview';

export default async function Review() {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: DM review needs your Supabase connection." />;
  return (<div className="max-w-3xl space-y-4"><Link href="/direct-messages" className="text-sm text-brand-deep underline">Direct messages</Link><h1 className="text-2xl font-semibold">Admin review of direct messages</h1><DmReview /></div>);
}
