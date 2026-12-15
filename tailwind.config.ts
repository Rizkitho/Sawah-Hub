import type { Config } from 'tailwindcss';
const v = (n: string) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: { extend: { colors: {
    bg: v('bg'), surface: v('surface'), fg: v('fg'), muted: v('muted'), line: v('line'),
    brand: v('brand'), 'brand-fg': v('brand-fg'), 'brand-deep': v('brand-deep'), ink: '#0A0A0A',
    ok: '#16A34A', warn: '#D97706', bad: '#DC2626',
  }, fontFamily: { sans: ['system-ui', 'Segoe UI', 'Tahoma', 'Noto Sans Arabic', 'sans-serif'] } } },
  plugins: [],
} satisfies Config;
