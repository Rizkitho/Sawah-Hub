'use server';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

// Each call runs an audited database function: a written reason is required and the access is logged.
export async function listDms(reason: string) {
  await requireAdmin(); const sb = await createClient();
  const { data, error } = await sb.rpc('admin_list_dms', { p_reason: reason });
  if (error) return { error: error.message, rows: [] as any[] };
  const { data: ppl } = await sb.from('profiles').select('id,full_name'); const n = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name]));
  return { error: '', rows: (data ?? []).map((r: any) => ({ id: r.channel_id, a: n.get(r.user_a) ?? '?', b: n.get(r.user_b) ?? '?', last: r.last_message_at })) };
}
export async function readDm(channel: string, reason: string) {
  await requireAdmin(); const sb = await createClient();
  const { data, error } = await sb.rpc('admin_read_dm', { p_channel: channel, p_reason: reason });
  if (error) return { error: error.message, rows: [] as any[] };
  const { data: ppl } = await sb.from('profiles').select('id,full_name'); const n = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name]));
  return { error: '', rows: (data ?? []).map((m: any) => ({ id: m.id, who: n.get(m.sender_id) ?? '?', at: m.created_at, body: m.body, files: (m.attachments ?? []).map((a: any) => a.name) })) };
}
