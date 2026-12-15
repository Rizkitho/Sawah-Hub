/** @type {import('next').NextConfig} */
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : undefined;
export default {
  images: { remotePatterns: supa ? [{ protocol: 'https', hostname: supa }] : [] },
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
};
