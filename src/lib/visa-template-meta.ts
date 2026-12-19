export const REGIONS = ['schengen', 'gulf', 'other'] as const;
export const AVAILABILITY = ['available', 'visa_free', 'on_arrival', 'embassy_only', 'suspended'] as const;
export const NATIONALITIES = ['Kuwaiti', 'Saudi'] as const; export type Nationality = (typeof NATIONALITIES)[number];
export const isNationality = (v: unknown): v is Nationality => (NATIONALITIES as readonly unknown[]).includes(v);
export const NAT_CLS: Record<Nationality, string> = { Kuwaiti: 'border-sky-600/40 text-sky-700 dark:text-sky-300', Saudi: 'border-emerald-600/40 text-emerald-700 dark:text-emerald-300' };
export type Region = (typeof REGIONS)[number]; export type Availability = (typeof AVAILABILITY)[number];
export const REGION_LABEL: Record<Region, string> = { schengen: 'Schengen', gulf: 'Gulf (GCC)', other: 'Other countries' };
export const AVAIL_UI: Record<Availability, { label: string; cls: string }> = {
  available: { label: 'Appointments available', cls: 'border-ok/50 text-ok' },
  visa_free: { label: 'No visa needed', cls: 'border-blue-600/40 text-blue-600' },
  on_arrival: { label: 'Visa on arrival', cls: 'border-blue-600/40 text-blue-600' },
  embassy_only: { label: 'Embassy only', cls: 'border-warn/60 text-warn' },
  suspended: { label: 'Suspended', cls: 'border-bad/50 text-bad' },
};
export const isRegion = (v: unknown): v is Region => (REGIONS as readonly unknown[]).includes(v);
export const isAvailability = (v: unknown): v is Availability => (AVAILABILITY as readonly unknown[]).includes(v);
// Cases can only be started for countries where the team books appointments
export const canBook = (a: string | null | undefined) => (a ?? 'available') === 'available';
