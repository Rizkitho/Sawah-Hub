import { hasSupabase } from '@/lib/supabase/env';
import { TopBar } from '@/components/TopBar';
import { Sidebar } from '@/components/Sidebar';
import { getBrand, logoUrl, requireProfile } from '@/lib/auth';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const brand = await getBrand();
  const logo = await logoUrl(brand);
  return (
    <>
      {!hasSupabase() && <div className="bg-warn/15 px-4 py-2 text-center text-sm">Demo mode: Supabase keys are not set. Sample data only; nothing is saved.</div>}
      <TopBar profile={profile} brand={brand} logo={logo} />
      <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
        <Sidebar role={profile.role} />
        <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
      </div>
    </>
  );
}
