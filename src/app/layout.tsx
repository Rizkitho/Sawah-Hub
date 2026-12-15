import './globals.css';
import type { Metadata } from 'next';
import { ThemeProvider } from 'next-themes';
import { getBrand } from '@/lib/auth';
import { getLang } from '@/lib/lang';
import { dirOf } from '@/lib/i18n';
import { ArabicDom } from '@/components/ArabicDom';

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBrand();
  return { title: `${b.company_name} Hub`, description: 'Operations, SLA & team collaboration' };
}
const hexToRgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`; };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [b, lang] = await Promise.all([getBrand(), getLang()]);
  const style = { '--brand': hexToRgb(b.primary_color), '--brand-deep': hexToRgb(b.deep_color) } as React.CSSProperties;
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning style={style}>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>{children}</ThemeProvider>
        {lang === 'ar' && <ArabicDom />}
      </body>
    </html>
  );
}
