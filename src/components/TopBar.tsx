import { ThemeSync, ThemeToggle } from './ThemeToggle';
import { ClockButton } from './ClockButton';
import { LangToggle } from './LangToggle';
import { signOut } from '@/app/login/actions';
import { t, tk, type Lang } from '@/lib/i18n';
import type { MyShift } from '@/lib/clock';
import type { AttendanceRow } from '@/lib/roster';
import type { Brand, Profile } from '@/lib/types';

// Always brand-black so the white logo reads in both themes.
export function TopBar({ profile, brand, logo, lang, shifts, attendance }: { profile: Profile; brand: Brand; logo: string; lang: Lang; shifts: MyShift[]; attendance: AttendanceRow[] }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 bg-ink px-4 text-white">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt={`${brand.company_name} logo`} className="h-11 w-auto" />
      </div>
      <div className="flex items-center gap-2">
        {profile.id !== 'demo' && <ClockButton shifts={shifts} attendance={attendance} lang={lang} />}
        <div className="hidden text-end leading-tight lg:block">
          <a href="/account" title="My account" className="text-sm font-medium hover:underline">{profile.full_name || 'Unnamed'}</a>
          <div className="text-xs text-white/60">{tk(lang, `role.${profile.role}`)} · {tk(lang, `dept.${profile.department}`)}</div>
        </div>
        <LangToggle lang={lang} />
        <ThemeSync saved={profile.theme_preference} userId={profile.id} />
        <ThemeToggle userId={profile.id} />
        <form action={signOut}><button className="rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10">{t(lang, 'shell.sign_out')}</button></form>
      </div>
    </header>
  );
}
