import { describe, expect, it } from 'vitest';
import {
  saintSchema,
  userSchema,
  viharSchema,
  type Attendance,
  type Registration,
  type User,
  type Vihar,
} from '../api/schemas';
import {
  canManageParticipants,
  canReopenVihar,
  filterVihars,
  formatDates,
  formatSadhuSummary,
  formatSadhviSummary,
  formatStartSlot,
  participantCount,
  participantsFor,
  routeOf,
  statusOf,
  summarize,
  viharStatus,
} from './vihars';

const vihar = (overrides: Partial<Vihar> = {}): Vihar => ({
  id: 'v1',
  title: 'Shrirampur Yatra',
  startCity: 'Shrirampur',
  destination: 'Pune',
  startDate: '2026-12-20',
  endDate: '2026-12-22',
  status: 'planned',
  distanceKm: 120,
  ...overrides,
});

describe('statusOf', () => {
  it('trusts the status supplied by the API', () => {
    expect(statusOf(vihar({ status: 'completed' }), '2026-12-21')).toBe('completed');
    expect(viharStatus(vihar({ status: 'completed' }), '2026-12-21')).toBe('completed');
  });

  it('treats a vihar with completedAt as completed even before endDate or with non-completed status', () => {
    expect(
      statusOf(
        vihar({ status: 'active', endDate: '2026-12-22', completedAt: '2026-12-20T09:00:00Z' }),
        '2026-12-20',
      ),
    ).toBe('completed');
    expect(
      viharStatus(
        vihar({ status: 'planned', startDate: '2026-12-25', endDate: '2026-12-27', completedAt: '2026-12-20T09:00:00Z' }),
        '2026-12-20',
      ),
    ).toBe('completed');
    expect(
      statusOf(
        vihar({ status: '', startDate: '2026-12-20', endDate: '2026-12-22', completedAt: '2026-12-20T09:00:00Z' }),
        '2026-12-20',
      ),
    ).toBe('completed');
  });

  it('ignores null or blank completedAt values', () => {
    expect(statusOf(vihar({ status: 'active', completedAt: null }), '2026-12-20')).toBe('active');
    expect(statusOf(vihar({ status: 'planned', completedAt: '   ' }), '2026-12-19')).toBe('planned');
  });

  it('falls back to the dates when no known status is supplied', () => {
    expect(statusOf(vihar({ status: '', endDate: '2026-12-19' }), '2026-12-20')).toBe('completed');
    expect(statusOf(vihar({ status: '', startDate: '2026-12-20', endDate: '2026-12-22' }), '2026-12-20')).toBe('active');
    expect(statusOf(vihar({ status: '', startDate: '2026-12-25', endDate: '2026-12-27' }), '2026-12-20')).toBe('planned');
  });
});

describe('canReopenVihar', () => {
  it('returns true only when manually completed on or before endDate', () => {
    expect(
      canReopenVihar(
        vihar({ status: 'completed', endDate: '2026-12-22', completedAt: '2026-12-20T09:00:00Z' }),
        '2026-12-20',
      ),
    ).toBe(true);
    expect(
      canReopenVihar(
        vihar({ status: 'completed', endDate: '2026-12-22', completedAt: '2026-12-22T09:00:00Z' }),
        '2026-12-22',
      ),
    ).toBe(true);
  });

  it('returns false when endDate has passed or vihar was not manually completed', () => {
    expect(
      canReopenVihar(
        vihar({ status: 'completed', endDate: '2026-12-19', completedAt: '2026-12-19T09:00:00Z' }),
        '2026-12-20',
      ),
    ).toBe(false);
    expect(
      canReopenVihar(vihar({ status: 'completed', endDate: '2026-12-22', completedAt: null }), '2026-12-20'),
    ).toBe(false);
    expect(
      canReopenVihar(vihar({ status: 'completed', endDate: '2026-12-22' }), '2026-12-20'),
    ).toBe(false);
  });
});

describe('participantCount', () => {
  it('prefers the count the API already calculated', () => {
    expect(participantCount(vihar({ participants: 42 }), [{ viharId: 'v1', userId: 'u1' }])).toBe(42);
  });

  it('counts registrations when the API sends none', () => {
    expect(
      participantCount(vihar(), [
        { viharId: 'v1', userId: 'u1' },
        { viharId: 'v1', userId: 'u2' },
        { viharId: 'v2', userId: 'u3' },
      ]),
    ).toBe(2);
  });
});

describe('routeOf', () => {
  it('renders the route and distance', () => {
    expect(routeOf(vihar())).toBe('Shrirampur → Pune · 120 km');
  });

  it('degrades cleanly when route details are missing', () => {
    expect(routeOf(vihar({ startCity: null, destination: null, distanceKm: null }))).toBe('Route not set');
    expect(routeOf(vihar({ destination: null, distanceKm: null }))).toBe('Shrirampur');
  });
});

describe('formatStartSlot', () => {
  it('maps morning, afternoon, and evening case-insensitively with trimming', () => {
    expect(formatStartSlot('morning')).toBe('Morning');
    expect(formatStartSlot('  AFTERNOON ')).toBe('Afternoon');
    expect(formatStartSlot('EvEnInG')).toBe('Evening');
  });

  it('returns null for missing, blank, or unknown values', () => {
    expect(formatStartSlot()).toBeNull();
    expect(formatStartSlot(null)).toBeNull();
    expect(formatStartSlot('')).toBeNull();
    expect(formatStartSlot('   ')).toBeNull();
    expect(formatStartSlot('midnight')).toBeNull();
  });
});

describe('viharSchema', () => {
  it('accepts separate Sadhu and Sadhvi fields alongside nullish values', () => {
    const parsed = viharSchema.parse({
      id: 'v1',
      title: 'Shrirampur Yatra',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      sadhuName: 'Acharya Shri Mahashraman Ji',
      sadhuCount: 5,
      sadhviName: 'Sadhvi Shri Kanakprabha Ji',
      sadhviCount: 3,
    });
    expect(parsed.sadhuName).toBe('Acharya Shri Mahashraman Ji');
    expect(parsed.sadhuCount).toBe(5);
    expect(parsed.sadhviName).toBe('Sadhvi Shri Kanakprabha Ji');
    expect(parsed.sadhviCount).toBe(3);

    const parsedNullish = viharSchema.parse({
      id: 'v2',
      title: 'Empty Monastic Yatra',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      sadhuName: null,
      sadhuCount: null,
      sadhviName: null,
      sadhviCount: null,
      completedAt: null,
    });
    expect(parsedNullish.sadhviName).toBeNull();
    expect(parsedNullish.sadhviCount).toBeNull();
    expect(parsedNullish.completedAt).toBeNull();

    const parsedExtended = viharSchema.parse({
      id: 'v3',
      title: 'Completed Yatra',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      completedAt: '2026-12-20T09:00:00Z',
      registeredUserIds: ['u1', 'u2'],
      presentUserIds: ['u1'],
    });
    expect(parsedExtended.completedAt).toBe('2026-12-20T09:00:00Z');
    expect(parsedExtended.registeredUserIds).toEqual(['u1', 'u2']);
    expect(parsedExtended.presentUserIds).toEqual(['u1']);
  });

  it('accepts optional avatarVersion on userSchema and category/photoVersion on saintSchema', () => {
    expect(
      userSchema.parse({ id: 'u1', name: 'Asha', role: 'Super Admin', avatarVersion: 'v1' }).avatarVersion,
    ).toBe('v1');
    expect(userSchema.parse({ id: 'u2', name: 'Rohan', role: 'Sevak' }).avatarVersion).toBeUndefined();
    expect(
      saintSchema.parse({ id: 's1', name: 'Muni Ji', category: 'sadhu', photoVersion: 'p1' }),
    ).toMatchObject({ category: 'sadhu', photoVersion: 'p1' });
    expect(
      saintSchema.parse({ id: 's2', name: 'Sadhvi Ji', category: 'sadhvi', photoVersion: null }),
    ).toMatchObject({ category: 'sadhvi', photoVersion: null });
    expect(saintSchema.parse({ id: 's3', name: 'Legacy Saint' })).toMatchObject({ id: 's3', name: 'Legacy Saint' });
  });
});

describe('formatSadhuSummary', () => {
  it('formats singular and plural Sadhu counts alongside the Sadhu name', () => {
    expect(
      formatSadhuSummary({ sadhuName: 'Acharya Shri Mahashraman Ji', sadhuCount: 1 }),
    ).toBe('Acharya Shri Mahashraman Ji · 1 Sadhu');
    expect(
      formatSadhuSummary({ sadhuName: '  Acharya Shri Mahashraman Ji  ', sadhuCount: 5 }),
    ).toBe('Acharya Shri Mahashraman Ji · 5 Sadhus');
  });

  it('handles name-only, count-only, and empty values cleanly', () => {
    expect(formatSadhuSummary({ sadhuName: 'Muni Shri Praman Sagar Ji', sadhuCount: null })).toBe(
      'Muni Shri Praman Sagar Ji',
    );
    expect(formatSadhuSummary({ sadhuName: '', sadhuCount: 1 })).toBe('1 Sadhu');
    expect(formatSadhuSummary({ sadhuName: null, sadhuCount: 3 })).toBe('3 Sadhus');
    expect(formatSadhuSummary({ sadhuName: '', sadhuCount: null })).toBeNull();
    expect(formatSadhuSummary({ sadhuName: '   ', sadhuCount: undefined })).toBeNull();
    expect(formatSadhuSummary({ sadhuName: undefined, sadhuCount: 0 })).toBeNull();
    expect(formatSadhuSummary({ sadhuName: null, sadhuCount: -1 })).toBeNull();
  });
});

describe('formatSadhviSummary', () => {
  it('formats singular and plural Sadhvi counts alongside the Sadhvi name', () => {
    expect(
      formatSadhviSummary({ sadhviName: 'Sadhvi Shri Kanakprabha Ji', sadhviCount: 1 }),
    ).toBe('Sadhvi Shri Kanakprabha Ji · 1 Sadhvi');
    expect(
      formatSadhviSummary({ sadhviName: '  Sadhvi Shri Vishrutvibha Ji  ', sadhviCount: 4 }),
    ).toBe('Sadhvi Shri Vishrutvibha Ji · 4 Sadhvis');
  });

  it('handles name-only, count-only, and empty values cleanly', () => {
    expect(formatSadhviSummary({ sadhviName: 'Sadhvi Shri Kanakprabha Ji', sadhviCount: null })).toBe(
      'Sadhvi Shri Kanakprabha Ji',
    );
    expect(formatSadhviSummary({ sadhviName: '', sadhviCount: 1 })).toBe('1 Sadhvi');
    expect(formatSadhviSummary({ sadhviName: null, sadhviCount: 2 })).toBe('2 Sadhvis');
    expect(formatSadhviSummary({ sadhviName: '', sadhviCount: null })).toBeNull();
    expect(formatSadhviSummary({ sadhviName: '   ', sadhviCount: undefined })).toBeNull();
    expect(formatSadhviSummary({ sadhviName: undefined, sadhviCount: 0 })).toBeNull();
    expect(formatSadhviSummary({ sadhviName: null, sadhviCount: -2 })).toBeNull();
  });
});

describe('filterVihars', () => {
  const vihars = [
    vihar({
      id: 'v1',
      title: 'Shrirampur Yatra',
      destination: 'Kolhapur',
      status: 'active',
      sadhuName: 'Acharya Shri Mahashraman Ji',
      sadhviName: 'Sadhvi Shri Vishrutvibha Ji',
      startSlot: 'morning',
    }),
    vihar({
      id: 'v2',
      title: 'Pune Sangh Yatra',
      startCity: 'Pune',
      destination: 'Nashik',
      status: 'planned',
      sadhviName: 'Sadhvi Shri Kanakprabha Ji',
      startSlot: 'afternoon',
    }),
    vihar({
      id: 'v3',
      title: 'Old Yatra',
      destination: 'Mumbai',
      status: 'completed',
      sadhuName: '',
      sadhviName: '',
      startSlot: 'evening',
    }),
  ];

  it('matches the title or either route city, case-insensitively', () => {
    expect(filterVihars(vihars, { query: 'pune', status: 'all' }).map(item => item.id)).toEqual(['v2']);
    expect(filterVihars(vihars, { query: '  YATRA ', status: 'all' }).map(item => item.id)).toEqual(['v1', 'v2', 'v3']);
  });

  it('matches sadhuName, sadhviName, and formatted startSlot, case-insensitively', () => {
    expect(filterVihars(vihars, { query: 'mahashraman', status: 'all' }).map(item => item.id)).toEqual(['v1']);
    expect(filterVihars(vihars, { query: 'vishrutvibha', status: 'all' }).map(item => item.id)).toEqual(['v1']);
    expect(filterVihars(vihars, { query: '  KANAKPRABHA ', status: 'all' }).map(item => item.id)).toEqual(['v2']);
    expect(filterVihars(vihars, { query: 'morning', status: 'all' }).map(item => item.id)).toEqual(['v1']);
    expect(filterVihars(vihars, { query: 'EVENING', status: 'all' }).map(item => item.id)).toEqual(['v3']);
  });

  it('combines the search with the status filter', () => {
    expect(filterVihars(vihars, { query: 'yatra', status: 'active' }).map(item => item.id)).toEqual(['v1']);
    expect(filterVihars(vihars, { query: '', status: 'completed' }).map(item => item.id)).toEqual(['v3']);
  });
});

describe('summarize', () => {
  it('counts each status and the participants', () => {
    const summary = summarize(
      [
        vihar({ id: 'v1', status: 'active', participants: 5 }),
        vihar({ id: 'v2', status: 'planned' }),
        vihar({ id: 'v3', status: 'completed', participants: 2 }),
      ],
      [
        { viharId: 'v2', userId: 'u1' },
        { viharId: 'v2', userId: 'u2' },
      ],
    );

    expect(summary).toEqual({ total: 3, active: 1, planned: 1, completed: 1, participants: 9 });
  });
});

describe('formatDates', () => {
  it('shows one date for a single-day Vihar and a range otherwise', () => {
    expect(formatDates(vihar({ startDate: '2026-12-20', endDate: '2026-12-20' }))).toContain('2026');
    expect(formatDates(vihar())).toContain('–');
  });
});

describe('canManageParticipants', () => {
  it('allows Super Admin and State Admin only', () => {
    expect(canManageParticipants('Super Admin')).toBe(true);
    expect(canManageParticipants('State Admin')).toBe(true);
    expect(canManageParticipants('Seva Coordinator')).toBe(false);
    expect(canManageParticipants('Sevak')).toBe(false);
    expect(canManageParticipants('')).toBe(false);
  });
});

describe('participantsFor', () => {
  const users: User[] = [
    { id: 'u1', name: 'Zoya Shah', role: 'Super Admin', city: 'Pune' },
    { id: 'u2', name: 'Rohan Mehta', role: 'Sevak', city: 'Mumbai' },
    { id: 'u3', name: 'Ananya Jain', role: 'Seva Coordinator', city: 'Nashik' },
    { id: 'u4', name: 'Devika Patel', role: 'Sevak', city: 'Surat' },
  ];

  it('puts the organiser first, sorts others alphabetically, skips missing users, and computes attendance flags', () => {
    const targetVihar = vihar({ id: 'v1', createdBy: 'u1' });
    const registrations: Registration[] = [
      { viharId: 'v1', userId: 'u2' },
      { viharId: 'v1', userId: 'u3' },
      { viharId: 'v1', userId: 'u1' },
      { viharId: 'v1', userId: 'u-missing' },
      { viharId: 'v1', userId: 'u2' }, // duplicate registration
      { viharId: 'v2', userId: 'u4' }, // different vihar
    ];
    const attendance: Attendance[] = [
      { viharId: 'v1', userId: 'u2', date: '2026-12-20', verified: false },
      { viharId: 'v1', userId: 'u3', date: '2026-12-20', verified: false },
      { viharId: 'v1', userId: 'u3', date: '2026-12-21', verified: true },
      { viharId: 'v2', userId: 'u2', date: '2026-12-20', verified: true }, // different vihar
    ];

    const list = participantsFor(targetVihar, registrations, users, attendance);

    expect(list.map(item => item.user.id)).toEqual(['u1', 'u3', 'u2']);
    expect(list[0]).toMatchObject({
      isOrganiser: true,
      hasCheckIn: false,
      hasVerifiedAttendance: false,
    });
    expect(list[1]).toMatchObject({
      isOrganiser: false,
      hasCheckIn: true,
      hasVerifiedAttendance: true,
    });
    expect(list[2]).toMatchObject({
      isOrganiser: false,
      hasCheckIn: true,
      hasVerifiedAttendance: false,
    });
  });
});
