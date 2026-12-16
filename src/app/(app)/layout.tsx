import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { TopBar } from '@/components/TopBar';
import { Sidebar } from '@/components/Sidebar';
import { getBrand, logoUrl, requireProfile } from '@/lib/auth';
import { getLang } from '@/lib/lang';
import { t } from '@/lib/i18n';
import type { MyShift } from '@/lib/clock';
import type { AttendanceRow } from '@/lib/roster';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const [brand, lang] = await Promise.all([getBrand(), getLang()]);
  const logo = await logoUrl(brand);
  let shifts: MyShift[] = [], attendance: AttendanceRow[] = [];
  if (hasSupabase()) {
    // my shifts from 12 hours ago to 24 hours ahead, for the top-bar clock
    const sb = await createClient(); const now = Date.now();
    const { data } = await sb.from('shifts').select('id,start_at,end_at,shift_label').eq('user_id', profile.id)
      .gt('end_at', new Date(now - 432e5).toISOString()).lt('start_at', new Date(now + 864e5).toISOString()).order('start_at');
    shifts = (data ?? []) as MyShift[];
    if (shifts.length) attendance = ((await sb.from('attendance').select('shift_id,user_id,clocked_in_at,clocked_out_at,late_minutes,punctuality').in('shift_id', shifts.map((s) => s.id))).data ?? []) as AttendanceRow[];
  }
  return (
    <>
      {!hasSupabase() && <div className="bg-warn/15 px-4 py-2 text-center text-sm">{t(lang, 'shell.demo')}</div>}
      <TopBar profile={profile} brand={brand} logo={logo} lang={lang} shifts={shifts} attendance={attendance} />
      <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
        <Sidebar role={profile.role} dept={profile.department} lang={lang} />
        <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
      </div>
    </>
  );
}
