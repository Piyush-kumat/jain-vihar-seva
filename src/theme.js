// Jain Vihar Seva - shared colours, roles and helpers
export const COLORS = {
  maroon: '#7F1D1D',
  maroonDark: '#5C1212',
  saffron: '#EA7B1E',
  gold: '#F59E0B',
  cream: '#FFF8EC',
  card: '#FFFFFF',
  ink: '#292524',
  muted: '#78716C',
  faint: '#A8A29E',
  border: '#EDE3D3',
  green: '#15803D',
  greenBg: '#DCFCE7',
  redBg: '#FEE2E2',
  amberBg: '#FEF3C7',
  blueBg: '#DBEAFE',
};

export const ROLES = {
  SUPER_ADMIN: 'Super Admin',
  STATE_ADMIN: 'State Admin',
  CITY_COORDINATOR: 'City Coordinator',
  SANGH_COORDINATOR: 'Sangh Coordinator',
  SEVAK: 'Vihar Sevak',
  GENERAL: 'General User',
};

export const ROLE_LIST = Object.values(ROLES);

// Who may create/publish Vihar updates
export const canManageVihar = (role) =>
  [ROLES.SUPER_ADMIN, ROLES.STATE_ADMIN, ROLES.CITY_COORDINATOR, ROLES.SANGH_COORDINATOR].includes(role);

// Who may approve Vihar updates and manage the platform
export const canAdmin = (role) =>
  [ROLES.SUPER_ADMIN, ROLES.STATE_ADMIN, ROLES.CITY_COORDINATOR].includes(role);

export const roleBadgeColor = (role) => {
  switch (role) {
    case ROLES.SUPER_ADMIN: return COLORS.maroon;
    case ROLES.STATE_ADMIN: return '#9A3412';
    case ROLES.CITY_COORDINATOR: return COLORS.saffron;
    case ROLES.SANGH_COORDINATOR: return '#0E7490';
    case ROLES.SEVAK: return COLORS.green;
    default: return COLORS.muted;
  }
};

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export const formatDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const todayISO = () => new Date().toISOString().slice(0, 10);

// Transparent Top-3 scoring (business rule from the roadmap):
// verified attendance = 10 pts/day, punctual arrival bonus = +2, consistency is
// visible through the attendance count itself. No distance/hours-only ranking.
export const POINTS = { ATTENDANCE: 10, PUNCTUAL_BONUS: 2 };

export const DEMO_OTP = '1234';
