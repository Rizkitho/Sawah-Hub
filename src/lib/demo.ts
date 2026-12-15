import type { Category, Profile, Service } from './types';
export const DEMO_PROFILE: Profile = { id: 'demo', full_name: 'Mohamed Rizk', role: 'admin', department: 'management', is_active: true, theme_preference: 'system', respond_agent_name: null };
export const DEMO_CATEGORIES: Category[] = [{ id: 'c1', name: 'Visa services' }, { id: 'c2', name: 'Flights & hotels' }, { id: 'c3', name: 'Tours & packages' }];
const t = '2026-12-01T09:00:00Z';
export const DEMO_SERVICES: Service[] = [
  { id: 's1', category_id: 'c1', category_name: 'Visa services', title: 'Tourist visa processing', description: 'End-to-end handling of tourist visa applications, including document review and appointment booking.', pricing_notes: 'Service fee starts at EGP 1,500 per applicant. Embassy fees are charged separately.', procedure: 'Collect passport and photos\nReview documents against the checklist\nBook the embassy appointment\nSubmit and share the tracking number', is_active: true, updated_at: t },
  { id: 's2', category_id: 'c2', category_name: 'Flights & hotels', title: 'Flight and hotel reservations', description: 'Dummy reservations for visa applications and confirmed bookings for travel.', pricing_notes: 'Dummy reservation: fixed fee.', procedure: 'Get travel dates\nSearch options\nSend the quote\nIssue after payment', is_active: true, updated_at: t },
];
