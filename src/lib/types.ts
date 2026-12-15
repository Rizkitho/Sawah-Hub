export type Role = 'admin' | 'visa_manager' | 'team_leader' | 'agent' | 'management' | 'operations' | 'hr';
export type Dept = 'sales' | 'visa' | 'operations' | 'hr' | 'management';
export const ROLES: Role[] = ['admin', 'visa_manager', 'team_leader', 'agent', 'management', 'operations', 'hr'];
export const DEPTS: Dept[] = ['sales', 'visa', 'operations', 'hr', 'management'];
export type Profile = {
  id: string; full_name: string; role: Role; department: Dept; is_active: boolean;
  theme_preference: 'light' | 'dark' | 'system'; respond_agent_name: string | null;
};
export type Brand = { company_name: string; logo_path: string | null; primary_color: string; deep_color: string };
export type Category = { id: string; name: string };
export type Service = {
  id: string; category_id: string | null; category_name: string | null; title: string; description: string;
  pricing_notes: string; procedure: string; is_active: boolean; updated_at: string;
};
export type VisaDoc = { id: string; visa_id: string; file_path: string; file_name: string; mime: string | null; size: number | null; url: string | null };
