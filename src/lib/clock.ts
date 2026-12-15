// What the top-bar clock shows, from my shifts around now and my attendance rows.
import type { AttendanceRow } from './roster';
export type MyShift = { id: string; start_at: string; end_at: string; shift_label: string };
export type ClockState =
  | { kind: 'none' }
  | { kind: 'upcoming'; shift: MyShift; canClockIn: boolean }
  | { kind: 'running_late'; shift: MyShift; minutes: number }
  | { kind: 'in_shift'; shift: MyShift; att: AttendanceRow }
  | { kind: 'clocked_out'; shift: MyShift; att: AttendanceRow }
  | { kind: 'ended'; shift: MyShift };
const EARLY = 60 * 60e3; // clock-in opens 60 minutes before the shift

export function clockState(shifts: MyShift[], att: AttendanceRow[], now: number): ClockState {
  const sorted = [...shifts].sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at));
  // still clocked in (even past the end of the shift) → show In shift with Clock out
  const open = att.find((a) => !a.clocked_out_at);
  if (open) { const s = sorted.find((x) => x.id === open.shift_id); if (s) return { kind: 'in_shift', shift: s, att: open }; }
  const cur = sorted.find((s) => now >= +new Date(s.start_at) - EARLY && now < +new Date(s.end_at));
  if (cur) {
    const a = att.find((x) => x.shift_id === cur.id);
    if (a) return { kind: 'clocked_out', shift: cur, att: a };
    if (now < +new Date(cur.start_at)) return { kind: 'upcoming', shift: cur, canClockIn: true };
    return { kind: 'running_late', shift: cur, minutes: Math.floor((now - +new Date(cur.start_at)) / 60e3) };
  }
  const next = sorted.find((s) => +new Date(s.start_at) > now);
  const prev = [...sorted].reverse().find((s) => +new Date(s.end_at) <= now);
  if (prev && (!next || +new Date(next.start_at) - now > 6 * 3600e3) && now - +new Date(prev.end_at) < 12 * 3600e3) return { kind: 'ended', shift: prev };
  if (next) return { kind: 'upcoming', shift: next, canClockIn: false };
  return { kind: 'none' };
}
