import { requireAdmin } from '@/lib/auth';
import { DemoNotice } from '@/components/DemoNotice';
import { PerfTabs } from '@/components/PerfTabs';
import { OPTIONAL, SPEC } from '@/lib/respond-import';
import { hasSupabase } from '@/lib/supabase/env';
import { ImportClient } from './ImportClient';

export default async function ImportPage() {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: imports need your Supabase connection." />;
  return (
    <div className="max-w-4xl space-y-5"><h1 className="text-2xl font-semibold">Import respond.io report</h1><PerfTabs active="import" admin />
      <ImportClient required={SPEC.map((s) => s[0])} optional={OPTIONAL.map((s) => s[0])} /></div>
  );
}
