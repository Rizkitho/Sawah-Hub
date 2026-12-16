'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { CURRENT_PHASE, NAV } from '@/lib/permissions';
import type { Dept, Role } from '@/lib/types';
import { tk, type Lang } from '@/lib/i18n';

export function Sidebar({ role, dept, lang = 'en' }: { role: Role; dept?: Dept; lang?: Lang }) {
  const path = usePathname();
  const [unread, setUnread] = useState({ chat: 0, dm: 0 });
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const sb = createClient(); let t: ReturnType<typeof setTimeout>;
    const load = async () => {
      const { data } = await sb.rpc('unread_counts'); const c = { chat: 0, dm: 0 };
      (data ?? []).forEach((r: { channel_type: string; n: number }) => { if (r.channel_type === 'dm') c.dm += r.n; else c.chat += r.n; });
      setUnread(c);
    };
    load();
    const ch = sb.channel('unread-badges').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => { clearTimeout(t); t = setTimeout(load, 700); }).subscribe();
    return () => { clearTimeout(t); sb.removeChannel(ch); };
  }, [path]);
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto p-2 md:w-60 md:flex-col md:overflow-visible md:p-3">
      {NAV.filter((n) => n.roles.includes(role) && (!n.depts || !['agent', 'team_leader'].includes(role) || (dept != null && n.depts.includes(dept)))).map((n) => {
        const live = n.phase <= CURRENT_PHASE;
        const active = path.startsWith(n.href);
        const base = 'whitespace-nowrap rounded-md px-3 py-2 text-sm';
        return live ? (
          <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
            className={`${base} ${active ? 'bg-brand text-brand-fg font-semibold' : 'hover:bg-line/50'}`}>{tk(lang, `nav.${n.href}`)}{(n.href === '/chat' ? unread.chat : n.href === '/direct-messages' ? unread.dm : 0) > 0 && <span className="ms-2 rounded-full bg-brand px-1.5 text-xs text-brand-fg" aria-label="unread messages">{n.href === '/chat' ? unread.chat : unread.dm}</span>}</Link>
        ) : (
          <span key={n.href} className={`${base} cursor-not-allowed text-muted`} title={`Arrives in phase ${n.phase}`}>{tk(lang, `nav.${n.href}`)}</span>
        );
      })}
    </nav>
  );
}
