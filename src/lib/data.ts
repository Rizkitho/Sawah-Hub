import { createClient } from './supabase/server';
import { hasSupabase } from './supabase/env';
import { DEMO_CATEGORIES, DEMO_SERVICES } from './demo';
import type { Category, Service, VisaDoc } from './types';

export const clean = (q?: string) => (q ?? '').replace(/[,()%*\\"']/g, ' ').trim();
const has = (q: string | undefined, ...f: string[]) => { const s = (q ?? '').toLowerCase().trim(); return !s || f.some((x) => x.toLowerCase().includes(s)); };

export async function getCategories(): Promise<Category[]> {
  if (!hasSupabase()) return DEMO_CATEGORIES;
  const { data } = await (await createClient()).from('service_categories').select('*').order('name');
  return data ?? [];
}
export async function getServices(q?: string, cat?: string, includeInactive = false): Promise<Service[]> {
  if (!hasSupabase()) return DEMO_SERVICES.filter((s) => (!cat || s.category_id === cat) && has(q, s.title, s.description, s.pricing_notes, s.procedure));
  let query = (await createClient()).from('services').select('*, service_categories(name)').order('title');
  const s = clean(q);
  if (s) query = query.or(`title.ilike.%${s}%,description.ilike.%${s}%,pricing_notes.ilike.%${s}%,procedure.ilike.%${s}%`);
  if (cat) query = query.eq('category_id', cat);
  if (!includeInactive) query = query.eq('is_active', true);
  const { data } = await query;
  return (data ?? []).map((r: any) => ({ ...r, category_name: r.service_categories?.name ?? null }));
}
export async function getService(id: string): Promise<Service | null> {
  if (!hasSupabase()) return DEMO_SERVICES.find((s) => s.id === id) ?? null;
  const { data } = await (await createClient()).from('services').select('*, service_categories(name)').eq('id', id).maybeSingle();
  return data ? { ...data, category_name: data.service_categories?.name ?? null } : null;
}
export async function getVisaDocs(visaId: string): Promise<VisaDoc[]> {
  if (!hasSupabase()) return [];
  const supabase = await createClient();
  const { data } = await supabase.from('visa_documents').select('*').eq('visa_id', visaId).order('created_at');
  const docs = (data ?? []) as VisaDoc[];
  if (!docs.length) return [];
  const { data: signed } = await supabase.storage.from('visa-docs').createSignedUrls(docs.map((d) => d.file_path), 3600);
  const urls = new Map((signed ?? []).map((s: any) => [s.path, s.signedUrl as string]));
  return docs.map((d) => ({ ...d, url: urls.get(d.file_path) ?? null }));
}
