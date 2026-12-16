// Jain Vihar Seva - shared colours, fonts, roles and helpers.
//
// Visual language follows DESIGN.md (Mistral): warm cream surfaces, a saturated
// orange primary, sunshine accents and the signature sunset stripe. Legacy
// colour keys stay in place so existing screens keep working, but their values
// now point at the Mistral palette.
import { Platform } from 'react-native';

export const COLORS = {
  // Mistral core palette
  primary: '#fa520f',
  primaryDeep: '#cc3a05',
  onPrimary: '#ffffff',
  sunshine: '#ffb83e',
  sunshineDeep: '#ff8105',
  yellowSaturated: '#ffd900',
  cream: '#fff8e0',
  creamLight: '#fffaeb',
  creamDeep: '#fff0c2',
  ink: '#1f1f1f',
  charcoal: '#2c2c2c',
  steel: '#6a6a6a',
  stone: '#8a8a8a',
  card: '#ffffff',
  border: '#e6d5a8',
  hairline: '#e5e5e5',

  // Legacy keys - kept for existing screens, mapped onto the palette above.
  maroon: '#fa520f',
  maroonDark: '#cc3a05',
  saffron: '#ff8105',
  gold: '#ffb83e',
  muted: '#6a6a6a',
  faint: '#8a8a8a',
  green: '#15803D',
  greenBg: '#DCFCE7',
  redBg: '#FEE2E2',
  amberBg: '#fff0c2',
  blueBg: '#DBEAFE',
};

// Sunset stripe stops, used by the shell and page footers.
export const SUNSET = ['#fa520f', '#ff8105', '#ffb83e', '#ffd900', '#fff0c2'];

// Font families registered by useFonts in App.js. Newsreader stands in for the
// unavailable PP Editorial Old display face; mono falls back to the platform.
export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  bold: 'Inter_600SemiBold',
  display: 'Newsreader_400Regular',
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    default: 'monospace',
  }),
};

export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  section: 48,
  sectionLg: 64,
};

export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 20,
  full: 9999,
};

// Mobile-scaled type ramp from DESIGN.md. Spread into styles, e.g.
// <Text style={TYPE.display}>.
export const TYPE = {
  display: { fontFamily: FONTS.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.6 },
  title: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.3 },
  heading: { fontFamily: FONTS.medium, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  subheading: { fontFamily: FONTS.medium, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 23 },
  bodyMedium: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 23 },
  caption: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: FONTS.medium, fontSize: 12, lineHeight: 16 },
  eyebrow: { fontFamily: FONTS.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1 },
  button: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 18 },
  mono: { fontFamily: FONTS.mono, fontSize: 13, lineHeight: 20 },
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
    case ROLES.SUPER_ADMIN: return COLORS.primary;
    case ROLES.STATE_ADMIN: return COLORS.primaryDeep;
    case ROLES.CITY_COORDINATOR: return COLORS.sunshineDeep;
    case ROLES.SANGH_COORDINATOR: return COLORS.charcoal;
    case ROLES.SEVAK: return COLORS.steel;
    default: return COLORS.stone;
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
