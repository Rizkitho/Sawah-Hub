import { hasSupabase } from './supabase/env';
import { DEMO_PROFILE } from './demo';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';
import type { Brand, Profile } from './types';

export async function getBrand(): Promise<Brand> {
  if (!hasSupabase()) return { company_name: 'Sawah', logo_path: null, primary_color: '#F2A900', deep_color: '#B97A00' };
  const supabase = await createClient();
  const { data } = await supabase.from('brand_settings').select('*').eq('id', 1).single();
  return data ?? { company_name: 'Sawah', logo_path: null, primary_color: '#F2A900', deep_color: '#B97A00' };
}
export async function logoUrl(brand: Brand) {
  if (!brand.logo_path) return '/sawah-logo.png';
  const supabase = await createClient();
  return supabase.storage.from('branding').getPublicUrl(brand.logo_path).data.publicUrl;
}
export async function requireProfile(): Promise<Profile> {
  if (!hasSupabase()) return DEMO_PROFILE;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  if (!data || !data.is_active) { await supabase.auth.signOut(); redirect('/login?error=inactive'); }
  return data as Profile;
}
export async function requireAdmin() {
  const p = await requireProfile();
  if (p.role !== 'admin') redirect('/dashboard');
  return p;
}
