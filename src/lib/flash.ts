import { redirect } from 'next/navigation';
export const back = (path: string, k: 'ok' | 'error', m: string): never => redirect(`${path}${path.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(m)}`);
