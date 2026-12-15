'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

// Refreshes the page's server data when any of these tables change (Supabase Realtime; row-level security still applies)
export function LiveRefresh({ tables, every }: { tables: string[]; every?: number }) {
  const router = useRouter(); const key = tables.join(',');
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const sb = createClient(); let t: ReturnType<typeof setTimeout>;
    const bump = () => { clearTimeout(t); t = setTimeout(() => router.refresh(), 400); };
    let ch = sb.channel(`live-${key}`);
    key.split(',').forEach((tb) => { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: tb }, bump); });
    ch.subscribe();
    const iv = every ? setInterval(() => router.refresh(), every) : undefined;
    return () => { clearTimeout(t); if (iv) clearInterval(iv); sb.removeChannel(ch); };
  }, [router, key, every]);
  return null;
}
