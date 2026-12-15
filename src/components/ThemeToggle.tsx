'use client';
import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// Applies the saved account preference once per session so it follows the user across devices.
export function ThemeSync({ saved, userId }: { saved: string; userId: string }) {
  const { setTheme } = useTheme();
  useEffect(() => { if (userId === 'demo') return; const k = `theme-synced-${userId}`; if (!sessionStorage.getItem(k)) { setTheme(saved); sessionStorage.setItem(k, '1'); } }, [saved, userId, setTheme]);
  return null;
}

export function ThemeToggle({ userId }: { userId: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  async function toggle() {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
    if (process.env.NEXT_PUBLIC_SUPABASE_URL) await createClient().from('profiles').update({ theme_preference: next }).eq('id', userId);
  }
  return (
    <button onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to night mode'} title={dark ? 'Light mode' : 'Night mode'}
      className="grid h-9 w-9 place-items-center rounded-md text-white hover:bg-white/10">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
