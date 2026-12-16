import type { Dept } from './types';
import type { Role } from './types';
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin · SLA & Sales Mentor', visa_manager: 'Visa Supervisor', team_leader: 'Team leader', agent: 'Agent',
  management: 'Management', operations: 'Operations', hr: 'HR',
};
const ALL: Role[] = ['admin', 'visa_manager', 'team_leader', 'agent', 'management', 'operations', 'hr'];
// phase = when the page ships. Pages with phase > CURRENT_PHASE render as "soon".
export const CURRENT_PHASE = 6;
const NOHR: Role[] = ['admin', 'visa_manager', 'team_leader', 'agent', 'management', 'operations'];
// depts: when set, agents and team leaders see the item only in these departments.
export const NAV: { href: string; label: string; roles: Role[]; phase: number; depts?: Dept[] }[] = [
  { href: '/dashboard', label: 'Dashboard', roles: ALL, phase: 1 },
  { href: '/visa-templates', label: 'Visa templates (Kuwaiti)', roles: ALL, phase: 2 },
  { href: '/visa-cases', label: 'Client visa cases', roles: NOHR, phase: 2 },
  { href: '/visa-daily', label: 'Visa daily sheet', roles: ['admin', 'visa_manager', 'team_leader', 'agent', 'management', 'operations'], phase: 2, depts: ['visa'] },
  { href: '/visa-log', label: 'Visa operations log', roles: ['admin', 'visa_manager', 'team_leader', 'management', 'operations'], phase: 2 },
  { href: '/chat', label: 'Chat', roles: ALL, phase: 3 },
  { href: '/direct-messages', label: 'Direct messages', roles: ALL, phase: 3 },
  { href: '/roster', label: 'Roster', roles: ALL, phase: 4 },
  { href: '/attendance', label: 'Attendance', roles: ALL, phase: 4 },
  { href: '/breaks-swaps', label: 'Breaks & swaps', roles: ALL, phase: 4 },
  { href: '/daily-sheet', label: 'Daily sheet', roles: ['agent', 'team_leader', 'admin', 'management', 'operations', 'hr'], phase: 5, depts: ['sales'] },
  { href: '/daily-submissions', label: 'Daily submissions', roles: ALL, phase: 5 },
  { href: '/inquiries', label: 'Inquiries', roles: ALL, phase: 5 },
  { href: '/performance', label: 'Performance', roles: ALL, phase: 6 },
  { href: '/admin/users', label: 'Users & roles', roles: ['admin'], phase: 1 },
  { href: '/admin/branding', label: 'Branding', roles: ['admin'], phase: 1 },
  { href: '/admin/reports', label: 'Reports center', roles: ['admin'], phase: 6 },
  { href: '/ai-assistant', label: 'AI assistant', roles: ['admin'], phase: 6 },
];

export const canEditServices = (r: Role) => ['admin', 'team_leader', 'management', 'operations'].includes(r);
export const canEditVisa = (r: Role, d: Dept) => canEditServices(r) || r === 'visa_manager' || d === 'visa';
