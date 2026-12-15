import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { getBrand, logoUrl, requireAdmin } from '@/lib/auth';
import { saveBranding } from './actions';

export default async function BrandingPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: user and branding management need your Supabase connection." />;
  const sp = await searchParams;
  const brand = await getBrand();
  const logo = await logoUrl(brand);
  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-2xl font-semibold">Branding</h1>
      {sp.ok && <p role="status" className="rounded-md border border-ok/40 bg-ok/10 p-3 text-sm">{sp.ok}</p>}
      {sp.error && <p role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm">{sp.error}</p>}
      <form action={saveBranding} className="space-y-4 rounded-lg border border-line bg-surface p-4">
        <div className="grid h-40 place-items-center rounded-md bg-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="Current logo" className="max-h-36 w-auto" />
        </div>
        <label className="block text-sm">Logo (PNG, SVG, JPG or WebP, up to 4 MB). A transparent PNG or SVG with light artwork works best on the black bar.
          <input type="file" name="logo" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="field mt-1" /></label>
        <label className="block text-sm">Company name<input name="company_name" defaultValue={brand.company_name} className="field mt-1" /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Brand color<input name="primary_color" defaultValue={brand.primary_color} pattern="#[0-9a-fA-F]{6}" className="field mt-1" /></label>
          <label className="block text-sm">Deep brand color (text on white)<input name="deep_color" defaultValue={brand.deep_color} pattern="#[0-9a-fA-F]{6}" className="field mt-1" /></label>
        </div>
        <button className="btn">Save branding</button>
      </form>
    </div>
  );
}
