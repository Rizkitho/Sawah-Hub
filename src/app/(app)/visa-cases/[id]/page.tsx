import Link from 'next/link';
import { DownloadDocs, type DocFile } from '../DownloadDocs';
import { notFound, redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { ACTION_LABEL, STATUS, canNotify, canReview, fmt, isVisaTeam, salesCanEdit, visaCanEdit } from '@/lib/cases';
import { getLang } from '@/lib/lang';
import { t, tk } from '@/lib/i18n';
import { caseAlert, readSla } from '@/lib/visa-alerts';
import { kuwaitDateTime } from '@/lib/tz';
import { CaseAlertBadges } from '@/components/CaseAlertBadges';
import { TranslateButton } from '@/components/TranslateButton';
import { LiveRefresh } from '@/components/LiveRefresh';
import { KIND_LABEL } from '@/lib/checklist';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { addNote, claimCase, finishCase, markClientNotified, reviewCase, submitToVisa } from '../actions';
import { CaseUploader, InfoValue, Tick } from '../CaseClient';

export default async function CaseDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile(); if (p.role === 'hr') redirect('/dashboard');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: client visa cases need your Supabase connection." />;
  const { id } = await params; const sp = await searchParams; const sb = await createClient(); const lang = await getLang();
  const { data: c } = await sb.from('visa_cases').select('*').eq('id', id).maybeSingle(); if (!c) notFound();
  const [{ data: items }, { data: files }, { data: log }, { data: people }, { data: cfg }] = await Promise.all([
    sb.from('visa_case_items').select('*').eq('case_id', id).order('position'),
    sb.from('visa_case_files').select('*').eq('case_id', id).order('created_at'),
    sb.from('visa_case_log').select('*').eq('case_id', id).order('created_at').order('id'),
    sb.from('profiles').select('id,full_name'), sb.from('app_settings').select('value').eq('key', 'visa_sla').maybeSingle()]);
  const al = caseAlert(c, Date.now(), readSla(cfg?.value)); const salesOwner = c.submitted_by ?? c.created_by;
  const who = new Map<string, string>((people ?? []).map((x: any) => [x.id, x.full_name]));
  const signed = files?.length ? (await sb.storage.from('case-files').createSignedUrls(files.map((f: any) => f.file_path), 3600)).data ?? [] : [];
  const urls = new Map<string, string>(signed.map((x: any) => [x.path, x.signedUrl]));
  const dl = (u: string, name: string) => `${u}${u.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`;
  const sE = salesCanEdit(c, p), vE = visaCanEdit(c, p), st = STATUS[c.status];
  const IT = (items ?? []) as any[];
  const missing = IT.filter((i) => i.mandatory && !i.sales_done).length, unverified = IT.filter((i) => i.mandatory && !i.visa_done).length;
  const mand = IT.filter((i) => i.mandatory);
  const thumbs = (itemId: string) => (files ?? []).filter((f: any) => f.item_id === itemId).map((f: any) => {
    const u = urls.get(f.file_path);
    return u && f.mime?.startsWith('image/')
      // eslint-disable-next-line @next/next/no-img-element
      ? <a key={f.id} href={u} target="_blank" rel="noopener noreferrer" title={f.file_name}><img src={u} alt={f.file_name} loading="lazy" className="max-h-28 rounded border border-line bg-white" /></a>
      : <a key={f.id} href={u} target="_blank" rel="noopener noreferrer" className="rounded border border-line px-2 py-1 text-xs underline">{f.file_name}</a>; });
  // Files for the Visa team to download: numbered in checklist order, named after the checklist item.
  const order = new Map(IT.map((i, k) => [i.id, k]));
  const docFiles: DocFile[] = (files ?? []).filter((f: any) => urls.get(f.file_path)).sort((a: any, b: any) => (order.get(a.item_id) ?? 999) - (order.get(b.item_id) ?? 999))
    .map((f: any) => { const it = IT.find((i) => i.id === f.item_id); const k = (order.get(f.item_id) ?? 98) + 1; return { url: urls.get(f.file_path)!, name: `${String(k).padStart(2, '0')} ${it ? it.label.slice(0, 50) : 'Other'} - ${f.file_name}` }; });
  const details = [`Case VC-${c.case_no}`, `Client: ${c.client_name}`, `Destination: ${c.country}, ${c.visa_type}`, `Phone: ${c.client_phone ?? ''}`, `Address: ${c.client_address ?? ''}`, `Passport number: ${c.passport_no ?? ''}`, `Travel dates: ${c.travel_from ?? ''} to ${c.travel_to ?? ''}`, '', ...IT.filter((i) => i.kind === 'info').map((i) => `${i.label}: ${i.info_value ?? ''}`)].join('\r\n');
  const downloader = <DownloadDocs files={docFiles} folder={`VC-${c.case_no} ${c.client_name}`} details={details} />;
  const fileLink = (f: any) => { const u = urls.get(f.file_path); return u ? <a key={`d${f.id}`} href={dl(u, f.file_name)} className="text-xs text-brand-deep underline">Download {f.file_name}</a> : null; };
  const form = 'space-y-2';
  return (
    <div className="max-w-4xl space-y-4">
      <Link href="/visa-cases" className="text-sm text-brand-deep underline">All cases</Link>
      <div className="flex flex-wrap items-center gap-3"><h1 className="flex-1 text-2xl font-semibold">{c.client_name} <span className="text-base font-normal text-muted">VC-{c.case_no}</span></h1>
        <span className={`rounded border px-2 py-0.5 text-sm ${st?.cls ?? ''}`}>{tk(lang, `case.${c.status}`)}</span>
        <CaseAlertBadges a={al} lang={lang} full /></div>
      <LiveRefresh tables={['visa_cases', 'visa_case_log']} />
      <Flash ok={sp.ok} error={sp.error} />
      <section className="rounded-lg border border-line bg-surface p-4">
        <p className="font-medium">{c.country}: {c.visa_type} <span className="ms-2 rounded border border-line px-1.5 text-xs font-normal text-muted">{`${c.nationality ?? 'Kuwaiti'} nationals`}</span></p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          {[['Phone', c.client_phone], ['Address', c.client_address], ['Travel dates', c.travel_from && c.travel_to ? `${c.travel_from} to ${c.travel_to}` : 'Not set'], ['Passport number', c.passport_no || 'Not entered'], ['Started by', who.get(c.created_by) ?? ''], ['Submitted by (Sales)', who.get(salesOwner) ?? ''], ['Visa agent', who.get(c.assigned_visa) ?? 'Not assigned yet']].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>
      <TranslateButton type="visa_case" id={id} lang={lang} />
      {c.status === 'returned' && <div className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm"><b>Returned to {c.returned_to === 'sales' ? 'Sales' : 'the Visa team'} by the Visa manager.</b><p className="mt-1">{c.review_note}</p></div>}
      {c.appointment_at && ['booked', 'client_notified', 'approved'].includes(c.status) && (
        <section className={`space-y-2 rounded-lg border p-4 ${c.status === 'booked' ? 'border-cyan-600/50 bg-cyan-600/5' : 'border-ok/40 bg-ok/5'}`}>
          <h2 className="font-semibold">{t(lang, 'case.appointment')}</h2>
          <p className="text-lg font-semibold">{t(lang, 'case.appointment_kw', { when: kuwaitDateTime(c.appointment_at) })}</p>
          {c.appointment_ref && <p className="text-sm"><span className="text-muted">{t(lang, 'case.ref')}:</span> {c.appointment_ref}</p>}
          {c.appointment_notes && <p className="text-sm"><span className="text-muted">{t(lang, 'case.notes')}:</span> {c.appointment_notes}</p>}
          {c.booked_by && <p className="text-xs text-muted">{t(lang, 'case.booked_by', { name: who.get(c.booked_by) ?? '', when: fmt(c.booked_at) })}</p>}
          {c.status === 'client_notified' && <p className="text-sm text-ok">{t(lang, 'case.client_notified_done', { name: who.get(c.client_notified_by) ?? '', when: fmt(c.client_notified_at) })}</p>}
          {canNotify(c, p) && <form action={markClientNotified} className="flex flex-wrap items-center gap-3 pt-1"><input type="hidden" name="id" value={id} />
            <p className="text-sm">{t(lang, 'case.notify_prompt')}</p><button className="btn">{t(lang, 'case.client_notified_btn')}</button></form>}
          {c.status === 'booked' && !canNotify(c, p) && <p className="text-sm text-muted">Waiting for {who.get(salesOwner)} to notify the client.</p>}
        </section>)}
      {c.missing_note && !['collecting', 'approved'].includes(c.status) && <div className="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm"><b>Sales flagged missing items:</b> {c.missing_note}</div>}
      {c.status === 'approved' && <div className="rounded-md border border-ok/40 bg-ok/10 p-3 text-sm"><b>Approved and signed off</b> by {who.get(c.reviewed_by)}, {fmt(c.reviewed_at)}{c.review_note && <p className="mt-1">{c.review_note}</p>}</div>}

      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="mb-2 flex justify-between"><h2 className="font-semibold">{t(lang, 'case.sales_checklist')}</h2><span className="text-sm text-muted">{mand.filter((i) => i.sales_done).length} of {mand.length} required</span></div>
        {IT.map((i) => (
          <div key={i.id} className="space-y-2 border-t border-line py-3 first:border-0">
            <div className="flex gap-3"><Tick caseId={id} itemId={i.id} side="sales" checked={i.sales_done} disabled={!sE} label={i.label} />
              <div className="flex-1"><b className="text-sm">{i.label}</b>
                <p className="text-xs text-muted">{KIND_LABEL[i.kind as 'document']}, {i.mandatory ? 'required' : 'optional'}{i.sales_done && `. Collected by ${who.get(i.sales_by) ?? ''}, ${fmt(i.sales_at)}`}</p></div></div>
            {i.kind === 'info' ? <InfoValue caseId={id} itemId={i.id} value={i.info_value ?? ''} disabled={!sE} />
              : <div className="space-y-2"><div className="flex flex-wrap gap-2">{thumbs(i.id)}</div>{sE && <CaseUploader caseId={id} itemId={i.id} />}</div>}
          </div>))}
        {sE && (missing === 0
          ? <form action={submitToVisa} className="mt-3"><input type="hidden" name="id" value={id} /><button className="btn">Submit to Visa Team</button></form>
          : <form action={submitToVisa} className={`mt-3 ${form}`}><input type="hidden" name="id" value={id} />
              <p className="text-sm text-muted">{missing} required item(s) still missing. Collect them, or flag them and send anyway.</p>
              <textarea name="note" required minLength={5} rows={2} placeholder="Which items are missing and why?" className="field" /><button className="btn">Submit with missing items flagged</button></form>)}
      </section>

      {c.status !== 'collecting' && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <div className="mb-2 flex justify-between"><h2 className="font-semibold">{t(lang, 'case.portal_checklist')}</h2><span className="text-sm text-muted">{mand.filter((i) => i.visa_done).length} of {mand.length} required</span></div>
          <div className="mb-3 rounded-md border border-line bg-bg p-3"><p className="mb-2 text-sm text-muted">Everything Sales uploaded for this case, ready to submit on the visa website. The .zip also has a text file with the client details.</p>{downloader}</div>
          {IT.map((i) => (
            <div key={i.id} className="space-y-2 border-t border-line py-3 first:border-0">
              <div className="flex gap-3"><Tick caseId={id} itemId={i.id} side="visa" checked={i.visa_done} disabled={!vE} label={`Verify: ${i.label}`} />
                <div className="flex-1"><b className="text-sm">{i.label}</b>
                  <p className="text-xs text-muted">{KIND_LABEL[i.kind as 'document']}, {i.mandatory ? 'required' : 'optional'}. {i.sales_done ? 'Collected by Sales' : <span className="text-bad">Not collected</span>}{i.visa_done && `. Verified by ${who.get(i.visa_by) ?? ''}, ${fmt(i.visa_at)}`}</p></div></div>
              {i.kind === 'info' ? <p className="ps-7 text-sm">{i.info_value || <span className="text-muted">No detail entered</span>}</p>
                : <div className="space-y-1 ps-7"><div className="flex flex-wrap gap-2">{thumbs(i.id)}{!(files ?? []).some((f: any) => f.item_id === i.id) && <span className="text-xs text-muted">No file attached</span>}</div>
                    <div className="flex flex-wrap gap-3">{(files ?? []).filter((f: any) => f.item_id === i.id).map(fileLink)}</div></div>}
            </div>))}
          {c.status === 'submitted' && (isVisaTeam(p) || p.role === 'admin') && <form action={claimCase} className="mt-3"><input type="hidden" name="id" value={id} /><button className="btn">{t(lang, 'case.start_processing')}</button></form>}
          {vE && <form action={finishCase} className="mt-4 space-y-3 rounded-md border border-line p-3"><input type="hidden" name="id" value={id} />
            <h3 className="font-semibold">{t(lang, 'case.finish_title')}</h3>
            <p className="text-sm text-muted">{t(lang, 'case.finish_hint', { name: who.get(salesOwner) ?? 'Sales' })}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">{t(lang, 'case.appt_date')}<input type="date" name="date" required disabled={unverified > 0} className="field mt-1" /></label>
              <label className="text-sm">{t(lang, 'case.appt_time')}<input type="time" name="time" required disabled={unverified > 0} className="field mt-1" /></label>
              <label className="text-sm">{t(lang, 'case.appt_ref')}<input name="ref" maxLength={120} disabled={unverified > 0} className="field mt-1" /></label>
              <label className="text-sm">{t(lang, 'case.appt_notes')}<input name="notes" maxLength={500} disabled={unverified > 0} className="field mt-1" /></label>
            </div>
            <button className="btn" disabled={unverified > 0}>{t(lang, 'case.finish_btn')}</button>
            {unverified > 0 && <p className="text-xs text-muted">{t(lang, 'case.locked', { n: unverified })}</p>}</form>}
        </section>)}

      {['booked', 'client_notified'].includes(c.status) && !c.reviewed_at && canReview(p) && (
        <form action={reviewCase} className="space-y-2 rounded-lg border border-line bg-surface p-4"><input type="hidden" name="id" value={id} />
          <h2 className="font-semibold">Visa Supervisor quality check (optional)</h2><p className="text-sm text-muted">The booking is already with Sales. You can sign it off, or send it back with notes.</p>
          <textarea name="note" rows={2} placeholder="Notes (required when returning a case)" className="field" />
          <div className="flex flex-wrap gap-2"><button name="decision" value="approve" className="btn">Verified</button>
            <button name="decision" value="return_visa" className="btn-quiet">Return to Visa team</button><button name="decision" value="return_sales" className="btn-quiet">Return to Sales</button></div></form>)}
      {c.reviewed_at && ['booked', 'client_notified'].includes(c.status) && <p className="text-sm text-muted">Quality-checked by {who.get(c.reviewed_by)}, {fmt(c.reviewed_at)}{c.review_note ? `: ${c.review_note}` : ''}</p>}
      {c.status === 'pending_review' && (canReview(p)
        ? <form action={reviewCase} className="space-y-2 rounded-lg border border-line bg-surface p-4"><input type="hidden" name="id" value={id} />
            <h2 className="font-semibold">Visa Manager review</h2><p className="text-sm text-muted">Check the documents, photos and client details, then sign off or send the case back with notes.</p>
            <textarea name="note" rows={2} placeholder="Review notes (required when returning a case)" className="field" />
            <div className="flex flex-wrap gap-2"><button name="decision" value="approve" className="btn">Approve and sign off</button>
              <button name="decision" value="return_visa" className="btn-quiet">Return to Visa team</button><button name="decision" value="return_sales" className="btn-quiet">Return to Sales</button></div></form>
        : <p className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">Finished by the Visa team. Waiting for the Visa manager to review and sign off.</p>)}

      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">Case Activity Log</h2>
        <ol className="ms-1 space-y-3 border-s-2 border-line ps-4 text-sm">
          {(log ?? []).map((l: any) => (
            <li key={l.id}><span className="block text-xs text-muted">{fmt(l.created_at)}</span><b>{ACTION_LABEL[l.action] ?? l.action}</b> by {l.actor_name} <span className="rounded border border-line px-1.5 text-xs text-muted">{l.actor_role.replace('_', ' ')}</span>
              {l.detail && <p className="text-muted">{l.detail}</p>}</li>))}
        </ol>
        <form action={addNote} className="mt-4 flex gap-2"><input type="hidden" name="id" value={id} /><input name="note" required placeholder="Add a note to this case" className="field" /><button className="btn-quiet whitespace-nowrap">Add note</button></form>
      </section>
    </div>
  );
}
