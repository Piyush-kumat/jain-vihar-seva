// Vihar Hub mobile tokens from DESIGN.md. The deeper orange keeps small white
// action labels readable. Headings use Plus Jakarta Sans.
export const FONTS = {
  display: 'PlusJakartaSans_700Bold',
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  bold: 'Manrope_700Bold',
};

export const COLORS = {
  primary: '#fa520f', primaryDeep: '#cc3a05',
  sunshine: '#ffb83e', sunshineDeep: '#ff8105',
  cream: '#fff8e0', creamLight: '#fffaeb', creamDeep: '#fff0c2',
  ink: '#1f1f1f', charcoal: '#2c2c2c', muted: '#4a4a4a', faint: '#6a6a6a',
  border: '#e6d5a8', card: '#ffffff', white: '#ffffff',
  red: '#a62d0a', green: '#216344', greenBg: '#e8f4e8', redBg: '#ffede3',
  amberBg: '#fff0c2', blueBg: '#fffaeb',
  indigo: '#1f1f1f', yellow: '#ffd900', saffron: '#cc3a05',
  maroon: '#cc3a05', maroonDark: '#2c2c2c', gold: '#ffb83e',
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

export const canAdmin = role => [ROLES.SUPER_ADMIN, ROLES.STATE_ADMIN].includes(role);

export const roleBadgeColor = (role) => {
  switch (role) {
    case ROLES.SUPER_ADMIN: return COLORS.maroon;
    case ROLES.STATE_ADMIN: return COLORS.ink;
    case ROLES.CITY_COORDINATOR: return COLORS.saffron;
    case ROLES.SANGH_COORDINATOR: return COLORS.charcoal;
    case ROLES.SEVAK: return COLORS.green;
    default: return COLORS.muted;
  }
};

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// Pasted numbers often arrive as +91… / 91… / 0…; strip the trunk prefix
// before truncating, or the first 10 digits would be the wrong number.
export const normalizeMobile = (text) => {
  let digits = String(text || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
};

const DATE_LOCALES = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

export const formatDate = (iso, lang = 'en') => {
  if (!iso) return '-';
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(d)) return iso;
  return d.toLocaleDateString(DATE_LOCALES[lang] || 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const formatMonth = (iso, lang = 'en') => {
  if (!iso) return '';
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(d)) return '';
  return d.toLocaleDateString(DATE_LOCALES[lang] || 'en-IN', { month: 'short' });
};

// Vihar schedules and check-ins use the same India calendar day as the pilot service.
export const todayISO = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
