import { ThemeSync, ThemeToggle } from './ThemeToggle';
import { signOut } from '@/app/login/actions';
import { ROLE_LABEL } from '@/lib/permissions';
import type { Brand, Profile } from '@/lib/types';

// Always brand-black so the white logo reads in both themes.
export function TopBar({ profile, brand, logo }: { profile: Profile; brand: Brand; logo: string }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between bg-ink px-4 text-white">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt={`${brand.company_name} logo`} className="h-11 w-auto" />
      </div>
      <div className="flex items-center gap-2">
        <div className="hidden text-end leading-tight sm:block">
          <div className="text-sm font-medium">{profile.full_name || 'Unnamed'}</div>
          <div className="text-xs text-white/60">{ROLE_LABEL[profile.role]} · {profile.department}</div>
        </div>
        <ThemeSync saved={profile.theme_preference} userId={profile.id} />
        <ThemeToggle userId={profile.id} />
        <form action={signOut}><button className="rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10">Sign out</button></form>
      </div>
    </header>
  );
}
