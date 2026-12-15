import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { canEditServices } from '@/lib/permissions';
import { getCategories, getServices } from '@/lib/data';
import { hasSupabase } from '@/lib/supabase/env';
import { ConfirmForm } from '@/components/ConfirmForm';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { deleteService } from './actions';
import { TranslateButton } from '@/components/TranslateButton';
import { getLang } from '@/lib/lang';

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile(); const sp = await searchParams; const edit = canEditServices(p.role);
  const [cats, services, lang] = await Promise.all([getCategories(), getServices(sp.q, sp.cat, edit), getLang()]);
  const groups = new Map<string, typeof services>();
  services.forEach((s) => { const k = s.category_name ?? 'Uncategorized'; groups.set(k, [...(groups.get(k) ?? []), s]); });
  const sorted = [...groups.entries()].sort(([a], [b]) => (a === 'Uncategorized' ? 1 : b === 'Uncategorized' ? -1 : a.localeCompare(b)));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Services</h1>
        {edit && <Link href="/services/new" className="btn">Add service</Link>}
      </div>
      {!hasSupabase() && <DemoNotice />}
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={sp.q} placeholder="Search services, prices or steps" aria-label="Search services" className="field !w-auto min-w-64 flex-1" />
        <select name="cat" defaultValue={sp.cat ?? ''} aria-label="Category" className="field !w-auto">
          <option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn">Search</button>
        {(sp.q || sp.cat) && <Link href="/services" className="btn-quiet">Clear</Link>}
      </form>
      {!services.length && <p className="text-muted">{sp.q || sp.cat ? 'No services match your search.' : edit ? 'No services yet. Use Add service to create the first one.' : 'No services have been added yet.'}</p>}
      {sorted.map(([cat, list]) => (
        <section key={cat} className="space-y-2">
          <h2 className="font-medium text-muted">{cat} ({list.length})</h2>
          {list.map((s) => {
            const steps = s.procedure.split('\n').map((l) => l.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean);
            return (
              <details key={s.id} className="group rounded-lg border border-line bg-surface" open={Boolean(sp.q) && list.length < 4}>
                <summary className="flex cursor-pointer items-center gap-2 p-3 font-medium">
                  <span className="flex-1">{s.title}</span>
                  {!s.is_active && <span className="rounded border border-line px-2 py-0.5 text-xs text-muted">Hidden</span>}
                </summary>
                <div className="space-y-4 border-t border-line p-3 text-sm">
                  {s.description && <p className="whitespace-pre-line">{s.description}</p>}
                  {s.pricing_notes && (<div className="rounded-md border-s-4 border-brand bg-bg p-3"><div className="font-medium">Pricing notes</div><p className="whitespace-pre-line text-muted">{s.pricing_notes}</p></div>)}
                  {steps.length > 0 && (<div><div className="mb-1 font-medium">Procedure</div><ol className="list-decimal space-y-1 ps-6">{steps.map((st, i) => <li key={i}>{st}</li>)}</ol></div>)}
                  {hasSupabase() && <TranslateButton type="service" id={s.id} lang={lang} />}
                  {edit && (
                    <div className="flex gap-2">
                      <Link href={`/services/${s.id}/edit`} className="btn-quiet">Edit</Link>
                      <ConfirmForm action={deleteService} message={`Delete “${s.title}”? This cannot be undone.`}>
                        <input type="hidden" name="id" value={s.id} /><button className="btn-quiet text-bad">Delete</button>
                      </ConfirmForm>
                    </div>
                  )}
                </div>
              </details>
            );
          })}
        </section>
      ))}
    </div>
  );
}
