// Demo seed data (Shrirampur pilot).
// Replace these sample records with real, coordinator-verified data before
// production launch. Structure mirrors the planned Firestore collections:
// users, sanghs, saints, vihars, routes, registrations, attendance,
// announcements, seva_records, gallery.
import { ROLES } from '../theme';

export const SANGHS = [
  { id: 'SANGH001', name: 'Shrirampur Jain Sangh', city: 'Shrirampur', state: 'Maharashtra', coordinator: 'Sangh Coordinator Office', status: 'approved' },
  { id: 'SANGH002', name: 'Ahmednagar Jain Sangh', city: 'Ahmednagar', state: 'Maharashtra', coordinator: 'Sangh Coordinator Office', status: 'approved' },
  { id: 'SANGH003', name: 'Nashik Jain Sangh', city: 'Nashik', state: 'Maharashtra', coordinator: 'Sangh Coordinator Office', status: 'approved' },
  { id: 'SANGH004', name: 'Rahata Jain Sangh', city: 'Rahata', state: 'Maharashtra', coordinator: 'Sangh Coordinator Office', status: 'pending' },
];

// Approved Sadhu-Sadhviji profiles only. Exact route/movement details are
// restricted to approved users (see Vihar Detail screen note).
export const SAINTS = [
  { id: 'SAINT001', name: 'Sadhu Shri Demo Profile 1', order: 'Sample Panth (Demo)', city: 'Shrirampur', status: 'approved', note: 'Demo profile - replace with Sangh-approved information.' },
  { id: 'SAINT002', name: 'Sadhviji Shri Demo Profile 2', order: 'Sample Panth (Demo)', city: 'Ahmednagar', status: 'approved', note: 'Demo profile - replace with Sangh-approved information.' },
];

export const SEED_USERS = [
  { id: 'USER001', name: 'Piyush Kumat', mobile: '9876543210', city: 'Shrirampur', state: 'Maharashtra', role: ROLES.SUPER_ADMIN, status: 'approved', sevakId: 'JVS-MH-0001' },
  { id: 'USER002', name: 'Shrirampur City Coordinator', mobile: '9000000002', city: 'Shrirampur', state: 'Maharashtra', role: ROLES.CITY_COORDINATOR, status: 'approved', sevakId: 'JVS-MH-0002' },
  { id: 'USER003', name: 'Aarav Jain', mobile: '9000000003', city: 'Shrirampur', state: 'Maharashtra', role: ROLES.SEVAK, status: 'approved', sevakId: 'JVS-MH-0003' },
  { id: 'USER004', name: 'Meera Jain', mobile: '9000000004', city: 'Shrirampur', state: 'Maharashtra', role: ROLES.SEVAK, status: 'approved', sevakId: 'JVS-MH-0004' },
  { id: 'USER005', name: 'Kunal Jain', mobile: '9000000005', city: 'Rahata', state: 'Maharashtra', role: ROLES.SEVAK, status: 'approved', sevakId: 'JVS-MH-0005' },
  { id: 'USER006', name: 'Sneha Jain', mobile: '9000000006', city: 'Ahmednagar', state: 'Maharashtra', role: ROLES.SEVAK, status: 'pending', sevakId: 'JVS-MH-0006' },
];

export const SEED_VIHARS = [
  {
    id: 'VIHAR001', sanghId: 'SANGH001', title: 'Shrirampur to Rahata Vihar Seva',
    startCity: 'Shrirampur', destination: 'Rahata',
    startDate: '2026-12-15', endDate: '2026-12-20',
    status: 'active', approvalStatus: 'approved', createdBy: 'USER002',
    distanceKm: 18, schedule: 'Daily morning seva, assembled at Sangh Bhavan, Shrirampur',
    routeNote: 'Approved route shared with registered Sevaks only.',
    routeSegments: [
      { day: 1, from: 'Shrirampur', to: 'Vita Bay / Belapur Phata', km: 7 },
      { day: 2, from: 'Belapur Phata', to: 'Rahata', km: 11 },
    ],
  },
  {
    id: 'VIHAR002', sanghId: 'SANGH001', title: 'Shrirampur to Ahmednagar Vihar',
    startCity: 'Shrirampur', destination: 'Ahmednagar',
    startDate: '2027-01-05', endDate: '2027-01-12',
    status: 'planned', approvalStatus: 'approved', createdBy: 'USER002',
    distanceKm: 36, schedule: 'Morning assembly 6:00 AM at Shrirampur Sangh Bhavan',
    routeNote: 'Approved route shared with registered Sevaks only.',
    routeSegments: [
      { day: 1, from: 'Shrirampur', to: 'Yeola Phata (via Belapur)', km: 14 },
      { day: 2, from: 'Yeola Phata', to: 'Ahmednagar', km: 22 },
    ],
  },
  {
    id: 'VIHAR003', sanghId: 'SANGH003', title: 'Nashik Vihar Seva (New Submission)',
    startCity: 'Nashik', destination: 'Sinnar',
    startDate: '2027-01-20', endDate: '2027-01-25',
    status: 'planned', approvalStatus: 'pending', createdBy: 'USER002',
    distanceKm: 28, schedule: 'To be confirmed by Sangh',
    routeNote: 'Awaiting admin verification.',
    routeSegments: [
      { day: 1, from: 'Nashik', to: 'Sinnar', km: 28 },
    ],
  },
];

export const SEED_REGISTRATIONS = [
  { id: 'REG001', viharId: 'VIHAR001', userId: 'USER003', createdAt: '2026-12-14' },
  { id: 'REG002', viharId: 'VIHAR001', userId: 'USER004', createdAt: '2026-12-14' },
  { id: 'REG003', viharId: 'VIHAR001', userId: 'USER005', createdAt: '2026-12-14' },
  { id: 'REG004', viharId: 'VIHAR002', userId: 'USER003', createdAt: '2026-12-14' },
];

export const SEED_ATTENDANCE = [
  { id: 'ATT001', viharId: 'VIHAR001', userId: 'USER003', date: '2026-12-15', verified: true, punctual: true },
  { id: 'ATT002', viharId: 'VIHAR001', userId: 'USER004', date: '2026-12-15', verified: true, punctual: true },
  { id: 'ATT003', viharId: 'VIHAR001', userId: 'USER005', date: '2026-12-15', verified: true, punctual: false },
  { id: 'ATT004', viharId: 'VIHAR001', userId: 'USER003', date: '2026-12-14', verified: true, punctual: true },
  { id: 'ATT005', viharId: 'VIHAR001', userId: 'USER003', date: '2026-12-13', verified: true, punctual: true },
  { id: 'ATT006', viharId: 'VIHAR001', userId: 'USER004', date: '2026-12-14', verified: true, punctual: true },
];

export const SEED_ANNOUNCEMENTS = [
  { id: 'ANN001', title: 'Shrirampur to Rahata Vihar is Active', body: 'All registered Sevaks assemble today at 6:00 AM at Shrirampur Sangh Bhavan. Carry your Digital Sevak ID.', createdAt: '2026-12-15', createdBy: 'USER002', audience: 'Registered Sevaks' },
  { id: 'ANN002', title: 'New Sevak Registration Open', body: 'Sevaks from Shrirampur, Rahata and Ahmednagar can now register from the app. Digital ID is issued after approval.', createdAt: '2026-12-14', createdBy: 'USER001', audience: 'All Users' },
];

export const SEED_GALLERY = [
  { id: 'GAL001', title: 'Morning Assembly, Shrirampur', city: 'Shrirampur', date: '2026-12-15', emoji: '🪷', color: '#F59E0B' },
  { id: 'GAL002', title: 'Vihar Seva Route Day 1', city: 'Belapur Phata', date: '2026-12-15', emoji: '🚶', color: '#15803D' },
  { id: 'GAL003', title: 'Sevak Seva at Sangh Bhavan', city: 'Shrirampur', date: '2026-12-14', emoji: '🙏', color: '#7F1D1D' },
  { id: 'GAL004', title: 'Pratikraman Seva Support', city: 'Rahata', date: '2026-12-13', emoji: '📿', color: '#0E7490' },
  { id: 'GAL005', title: 'Community Seva Preparation', city: 'Ahmednagar', date: '2026-12-12', emoji: '✨', color: '#EA7B1E' },
  { id: 'GAL006', title: 'Evening Aarti Seva', city: 'Shrirampur', date: '2026-12-11', emoji: '🪔', color: '#9333EA' },
];

export function buildSeedState() {
  return {
    users: SEED_USERS,
    sanghs: SANGHS,
    saints: SAINTS,
    vihars: SEED_VIHARS,
    registrations: SEED_REGISTRATIONS,
    attendance: SEED_ATTENDANCE,
    announcements: SEED_ANNOUNCEMENTS,
    gallery: SEED_GALLERY,
    auditLog: [
      { id: 'AUD001', text: 'Demo data loaded for Shrirampur pilot', at: '2026-12-15' },
    ],
    counters: { user: 7, vihar: 4, reg: 5, att: 7, ann: 3 },
  };
}
