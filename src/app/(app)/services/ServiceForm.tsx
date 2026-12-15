import Link from 'next/link';
import { saveService } from './actions';
import type { Category, Service } from '@/lib/types';

export function ServiceForm({ service, categories }: { service?: Service; categories: Category[] }) {
  return (
    <form action={saveService} className="max-w-2xl space-y-4 rounded-lg border border-line bg-surface p-4">
      {service && <input type="hidden" name="id" value={service.id} />}
      <label className="block text-sm">Title<input name="title" required defaultValue={service?.title} className="field mt-1" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Category
          <select name="category_id" defaultValue={service?.category_id ?? ''} className="field mt-1">
            <option value="">Uncategorized</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="block text-sm">Or create a new category<input name="new_category" placeholder="e.g. Documents & translation" className="field mt-1" /></label>
      </div>
      <label className="block text-sm">Description<textarea name="description" rows={5} defaultValue={service?.description} className="field mt-1" /></label>
      <label className="block text-sm">Pricing notes<textarea name="pricing_notes" rows={3} defaultValue={service?.pricing_notes} className="field mt-1" /></label>
      <label className="block text-sm">Procedure (one step per line)<textarea name="procedure" rows={7} defaultValue={service?.procedure} className="field mt-1" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={service?.is_active ?? true} /> Visible to agents and HR</label>
      <div className="flex gap-2"><button className="btn">Save service</button><Link href="/services" className="btn-quiet">Cancel</Link></div>
    </form>
  );
}
