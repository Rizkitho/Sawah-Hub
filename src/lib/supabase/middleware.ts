import { hasSupabase } from './env';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
type C = { name: string; value: string; options: CookieOptions };
import { NextResponse, type NextRequest } from 'next/server';
export async function updateSession(req: NextRequest) {
  if (!hasSupabase()) return req.nextUrl.pathname.startsWith('/login') ? NextResponse.redirect(new URL('/dashboard', req.url)) : NextResponse.next();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list: C[]) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const isLogin = req.nextUrl.pathname.startsWith('/login');
  if (!user && req.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  if (!user && !isLogin) return NextResponse.redirect(new URL('/login', req.url));
  if (user && isLogin) return NextResponse.redirect(new URL('/dashboard', req.url));
  return res;
}
