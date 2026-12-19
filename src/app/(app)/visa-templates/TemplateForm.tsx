import Link from 'next/link';
import { itemsText, type Item } from '@/lib/checklist';
import { saveTemplate } from './actions';
import { AVAILABILITY, AVAIL_UI, NATIONALITIES, REGIONS, REGION_LABEL } from '@/lib/visa-template-meta';

type T = { id: string; country: string; visa_type: string; processing_time: string; photo_specs: string; processing_notes: string; checklist: Item[]; is_active: boolean;
  region?: string; availability?: string; nationality?: string; appointment_fee?: string; embassy_fee?: string; submission_centre?: string };
export function TemplateForm({ t, countries }: { t?: T; countries: string[] }) {
  const items = t?.checklist ?? [];
  return (
    <form action={saveTemplate} className="max-w-2xl space-y-4 rounded-lg border border-line bg-surface p-4">
      {t && <input type="hidden" name="id" value={t.id} />}
      <label className="block max-w-xs text-sm">Applicant nationality<select name="nationality" defaultValue={t?.nationality ?? 'Kuwaiti'} className="field mt-1">{NATIONALITIES.map((n) => <option key={n} value={n}>{`${n} nationals`}</option>)}</select></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Country<input name="country" list="countries" required defaultValue={t?.country} className="field mt-1" />
          <datalist id="countries">{countries.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className="block text-sm">Visa type<input name="visa_type" required defaultValue={t?.visa_type} placeholder="e.g. Tourist short stay" className="field mt-1" /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Region<select name="region" defaultValue={t?.region ?? 'other'} className="field mt-1">{REGIONS.map((r) => <option key={r} value={r}>{REGION_LABEL[r]}</option>)}</select></label>
        <label className="block text-sm">Availability<select name="availability" defaultValue={t?.availability ?? 'available'} className="field mt-1">{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAIL_UI[a].label}</option>)}</select></label>
        <label className="block text-sm">Processing time<input name="processing_time" defaultValue={t?.processing_time} placeholder="e.g. 15-30 days" className="field mt-1" /></label>
        <label className="block text-sm">Submission centre<input name="submission_centre" defaultValue={t?.submission_centre} placeholder="e.g. VFS Global Kuwait" className="field mt-1" /></label>
        <label className="block text-sm">Appointment / service fee<input name="appointment_fee" defaultValue={t?.appointment_fee} placeholder="e.g. 9 KWD" className="field mt-1" /></label>
        <label className="block text-sm">Embassy / visa fee<input name="embassy_fee" defaultValue={t?.embassy_fee} placeholder="e.g. 80 EUR" className="field mt-1" /></label>
      </div>
      <label className="block text-sm">Required documents (one per line; add (optional) at the end of optional ones)
        <textarea name="docs" rows={8} defaultValue={itemsText(items, 'document')} className="field mt-1" /></label>
      <label className="block text-sm">Photos required (one per line)<textarea name="photos" rows={2} defaultValue={itemsText(items, 'photo')} className="field mt-1" /></label>
      <label className="block text-sm">Client information needed (one per line, e.g. full residential address, phone, travel dates)
        <textarea name="info" rows={5} defaultValue={itemsText(items, 'info')} className="field mt-1" /></label>
      <label className="block text-sm">Photo specifications<textarea name="photo_specs" rows={2} defaultValue={t?.photo_specs} className="field mt-1" /></label>
      <label className="block text-sm">Processing notes (Markdown supported)<textarea name="processing_notes" rows={4} defaultValue={t?.processing_notes} className="field mt-1" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={t?.is_active ?? true} /> Visible to agents and HR</label>
      <div className="flex gap-2"><button className="btn">Save template</button><Link href={t ? `/visa-templates/${t.id}` : '/visa-templates'} className="btn-quiet">Cancel</Link></div>
    </form>
  );
}
