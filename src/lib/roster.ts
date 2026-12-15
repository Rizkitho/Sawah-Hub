export type LiveStatus = 'online' | 'break' | 'upcoming' | 'offline';
export type ShiftRow = { id: string; user_id: string; department: string; shift_label: string; start_at: string; end_at: string; name?: string };
export type BreakRow = { user_id: string; shift_id: string; started_at: string; minutes: number };
export const statusFor = (s: { id: string; start_at: string; end_at: string }, breaks: { shift_id: string }[], now: number): LiveStatus => {
  if (now >= +new Date(s.end_at)) return 'offline';
  if (now < +new Date(s.start_at)) return 'upcoming';
  return breaks.some((b) => b.shift_id === s.id) ? 'break' : 'online';
};
export const STATUS_UI: Record<LiveStatus, { label: string; dot: string; order: number }> = {
  online: { label: 'Online (in shift)', dot: 'bg-ok', order: 0 }, break: { label: 'On break', dot: 'bg-warn', order: 1 },
  upcoming: { label: 'Upcoming', dot: 'bg-blue-500', order: 2 }, offline: { label: 'Offline (shift ended)', dot: 'bg-muted', order: 3 },
};
export const hm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: '2-digit', month: 'short' });
export const canManageShifts = (role: string) => ['admin', 'operations', 'team_leader'].includes(role);
export const DEPT_LIST = ['sales', 'visa', 'operations', 'hr', 'management'] as const;
