'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { createClient } from '@/lib/supabase/server';

const P = '/breaks-swaps'; const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
async function run(fn: string, args: Record<string, unknown>, ok: string) {
  await requireProfile(); const { error } = await (await createClient()).rpc(fn, args);
  revalidatePath(P); if (error) back(P, 'error', error.message); back(P, 'ok', ok);
}
export async function requestBreak(fd: FormData) { await run('request_break', { p_minutes: parseInt(s(fd, 'minutes')) || 15, p_reason: s(fd, 'reason') }, 'Break requested. Waiting for the team leader in shift.'); }
export async function cancelBreak(fd: FormData) { await run('cancel_break', { p_id: s(fd, 'id') }, 'Break request cancelled.'); }
export async function decideBreak(fd: FormData) { const ok = s(fd, 'decision') === 'approve'; await run('decide_break', { p_id: s(fd, 'id'), p_approve: ok, p_note: s(fd, 'note') || null }, ok ? 'Break approved. The agent is now on break.' : 'Break denied.'); }
export async function endBreak(fd: FormData) { await run('end_break', { p_id: s(fd, 'id') }, 'Welcome back. Your break has ended.'); }
export async function requestSwap(fd: FormData) { await run('request_swap', { p_my_shift: s(fd, 'mine'), p_target_shift: s(fd, 'theirs'), p_note: s(fd, 'note') || null }, 'Swap requested. Your colleague has been notified.'); }
export async function respondSwap(fd: FormData) { const a = s(fd, 'decision') === 'accept'; await run('respond_swap', { p_id: s(fd, 'id'), p_accept: a }, a ? 'Swap accepted.' : 'Swap declined.'); }
export async function leaderSwap(fd: FormData) { const a = s(fd, 'decision') === 'approve'; await run('leader_swap_decision', { p_id: s(fd, 'id'), p_approve: a }, a ? 'Swap approved and applied to the roster.' : 'Swap rejected.'); }
export async function cancelSwap(fd: FormData) { await run('cancel_swap', { p_id: s(fd, 'id') }, 'Swap request cancelled.'); }
export async function setSwapSetting(fd: FormData) {
  const p = await requireProfile(); if (p.role !== 'admin') back(P, 'error', 'Only admins can change this setting.');
  const on = fd.get('on') === 'on'; const sb = await createClient();
  const { error } = await sb.from('app_settings').update({ value: on, updated_at: new Date().toISOString() }).eq('key', 'swap_requires_leader');
  if (error) back(P, 'error', error.message);
  await sb.rpc('log_event', { p_action: 'swap_setting_changed', p_details: { team_leader_signoff: on } });
  revalidatePath(P); back(P, 'ok', on ? 'Swaps now need team leader sign-off.' : 'Swaps now apply as soon as the colleague accepts.');
}
