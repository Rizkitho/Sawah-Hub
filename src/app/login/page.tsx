import { getBrand, logoUrl } from '@/lib/auth';
import { LoginForm } from './LoginForm';
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const brand = await getBrand();
  const logo = await logoUrl(brand);
  return (
    <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt={`${brand.company_name} logo`} className="h-44 w-auto" />
        <LoginForm notice={error === 'inactive' ? 'This account is deactivated. Contact your admin.' : undefined} />
      </div>
    </main>
  );
}
