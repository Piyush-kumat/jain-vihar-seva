// Clean pilot start: no mock/sample records.
// The only seeded account is the admin (Piyush Kumat). Every other member
// joins by creating their own account, so their name, mobile, city and
// sign-in are theirs alone. Vihars, saints, announcements, registrations
// and attendance start empty and are added by the admin and members.
import { ROLES } from '../theme.js';

// The pilot's organising Sangh. The admin picks an approved Sangh when
// publishing a Vihar, so this one approved Sangh stays as reference data.
export const SANGHS = [
  { id: 'SANGH001', name: 'Shrirampur Jain Sangh', city: 'Shrirampur', state: 'Maharashtra', coordinator: 'Sangh Coordinator Office', status: 'approved' },
];

export const SAINTS = [];

export const SEED_USERS = [
  { id: 'USER001', name: 'Piyush Kumat', mobile: '9876543210', city: 'Shrirampur', state: 'Maharashtra', role: ROLES.SUPER_ADMIN, status: 'approved' },
];

export const SEED_VIHARS = [];

export const SEED_REGISTRATIONS = [];

export const SEED_ATTENDANCE = [];

export const SEED_ANNOUNCEMENTS = [];

export function buildSeedState() {
  return {
    users: SEED_USERS,
    sanghs: SANGHS,
    saints: SAINTS,
    vihars: SEED_VIHARS,
    registrations: SEED_REGISTRATIONS,
    attendance: SEED_ATTENDANCE,
    announcements: SEED_ANNOUNCEMENTS,
    auditLog: [],
    counters: { user: 2, vihar: 1, reg: 1, att: 1, ann: 1 },
  };
}
