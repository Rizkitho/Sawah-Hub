import type { Profile } from './types';
export const STATUS: Record<string, { label: string; cls: string }> = {
  collecting: { label: 'Collecting (Sales)', cls: 'text-blue-600 border-blue-600/40' },
  submitted: { label: 'Waiting for Visa team', cls: 'text-amber-600 border-amber-600/40' },
  processing: { label: 'Visa processing', cls: 'text-violet-600 border-violet-600/40' },
  pending_review: { label: 'Awaiting manager review', cls: 'text-pink-600 border-pink-600/40' },
  returned: { label: 'Returned for fixes', cls: 'text-bad border-bad/40' },
  approved: { label: 'Approved', cls: 'text-ok border-ok/40' },
  booked: { label: 'Appointment booked – notify client', cls: 'text-cyan-600 border-cyan-600/40' },
  client_notified: { label: 'Client notified', cls: 'text-ok border-ok/40' },
};
// UI mirrors of the database rules (the database is the real enforcement)
type C = { status: string; returned_to: string | null; created_by: string };
export const isVisaTeam = (p: Profile) => p.department === 'visa' || p.role === 'visa_manager';
export const canStartCase = (p: Profile) => p.department === 'sales' || ['admin', 'team_leader', 'visa_manager'].includes(p.role);
export const canReview = (p: Profile) => p.role === 'admin' || p.role === 'visa_manager';
export const salesCanEdit = (c: C, p: Profile) => (c.status === 'collecting' || (c.status === 'returned' && c.returned_to === 'sales')) && (c.created_by === p.id || ['admin', 'team_leader'].includes(p.role));
export const visaCanEdit = (c: C, p: Profile) => (c.status === 'processing' || (c.status === 'returned' && c.returned_to === 'visa')) && (isVisaTeam(p) || p.role === 'admin');
export const fmt = (d: string | null) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const ACTION_LABEL: Record<string, string> = {
  case_created: 'Case created', item_collected: 'Item collected', item_unchecked: 'Item unchecked', detail_updated: 'Client detail updated', file_uploaded: 'File uploaded',
  submitted_to_visa: 'Submitted to Visa Team', visa_processing_started: 'Visa processing started', item_verified: 'Item verified', item_unverified: 'Item unverified',
  visa_application_finished: 'Visa application finished', approved_signed_off: 'Approved and signed off', return_visa: 'Returned to Visa team', return_sales: 'Returned to Sales', note_added: 'Note added',
  appointment_booked: 'Appointment booked', returned_to_sales_agent: 'Returned to submitting Sales agent', client_notified: 'Client notified',
};
export const canNotify = (c: { status: string; submitted_by: string | null; created_by: string }, p: Profile) =>
  c.status === 'booked' && ((c.submitted_by ?? c.created_by) === p.id || p.role === 'admin');
