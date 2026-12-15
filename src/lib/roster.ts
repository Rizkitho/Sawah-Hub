export type LiveStatus = 'online' | 'late' | 'break' | 'upcoming' | 'offline' | 'clocked_out';
export type ShiftRow = { id: string; user_id: string; department: string; shift_label: string; start_at: string; end_at: string; name?: string };
export type BreakRow = { user_id: string; shift_id: string; started_at: string; minutes: number };
export type AttendanceRow = { shift_id: string; user_id: string; clocked_in_at: string; clocked_out_at: string | null; late_minutes: number; punctuality: 'on_time' | 'late' };

// Live status from the schedule plus clock-in. Without attendance data (att undefined) it falls back to the schedule alone.
export const statusFor = (s: { id: string; start_at: string; end_at: string }, breaks: { shift_id: string }[], now: number, att?: AttendanceRow[] | null): LiveStatus => {
  const a = att?.find((x) => x.shift_id === s.id);
  if (a?.clocked_out_at && +new Date(a.clocked_out_at) <= now) return now >= +new Date(s.end_at) ? 'offline' : 'clocked_out';
  if (now >= +new Date(s.end_at)) return 'offline';
  if (now < +new Date(s.start_at)) return a ? 'online' : 'upcoming';
  if (breaks.some((b) => b.shift_id === s.id)) return 'break';
  if (att && !a) return 'late';
  return 'online';
};
export const minutesLate = (s: { start_at: string }, now: number) => Math.max(0, Math.floor((now - +new Date(s.start_at)) / 60000));

export type Punctuality = 'on_time' | 'late' | 'not_clocked_in' | 'upcoming';
export const punctualityFor = (s: { id: string; start_at: string }, att: AttendanceRow[], now: number): { p: Punctuality; late: number } => {
  const a = att.find((x) => x.shift_id === s.id);
  if (a) return { p: a.punctuality, late: a.late_minutes };
  return now < +new Date(s.start_at) ? { p: 'upcoming', late: 0 } : { p: 'not_clocked_in', late: minutesLate(s, now) };
};

export const STATUS_UI: Record<LiveStatus, { key: string; dot: string; order: number }> = {
  online: { key: 'roster.online', dot: 'bg-ok', order: 0 }, late: { key: 'roster.late', dot: 'bg-bad', order: 1 }, break: { key: 'roster.break', dot: 'bg-warn', order: 2 },
  upcoming: { key: 'roster.upcoming', dot: 'bg-blue-500', order: 3 }, clocked_out: { key: 'roster.clocked_out', dot: 'bg-muted', order: 4 }, offline: { key: 'roster.offline', dot: 'bg-muted', order: 5 },
};
export const hm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: '2-digit', month: 'short' });
export const canManageShifts = (role: string) => ['admin', 'operations', 'team_leader', 'visa_manager'].includes(role);
export const DEPT_LIST = ['sales', 'visa', 'operations', 'hr', 'management'] as const;
export const canSeeAllAttendance = (role: string) => ['admin', 'management', 'operations', 'hr', 'team_leader', 'visa_manager'].includes(role);
