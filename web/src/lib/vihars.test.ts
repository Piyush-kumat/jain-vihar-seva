import { describe, expect, it } from 'vitest';
import type { Attendance, Registration, User, Vihar } from '../api/schemas';
import {
  canManageParticipants,
  filterVihars,
  formatDates,
  participantCount,
  participantsFor,
  routeOf,
  statusOf,
  summarize,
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
  });

  it('falls back to the dates when no known status is supplied', () => {
    expect(statusOf(vihar({ status: '', endDate: '2026-12-19' }), '2026-12-20')).toBe('completed');
    expect(statusOf(vihar({ status: '', startDate: '2026-12-20', endDate: '2026-12-22' }), '2026-12-20')).toBe('active');
    expect(statusOf(vihar({ status: '', startDate: '2026-12-25', endDate: '2026-12-27' }), '2026-12-20')).toBe('planned');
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

describe('filterVihars', () => {
  const vihars = [
    vihar({ id: 'v1', title: 'Shrirampur Yatra', destination: 'Kolhapur', status: 'active' }),
    vihar({ id: 'v2', title: 'Pune Sangh Yatra', startCity: 'Pune', destination: 'Nashik', status: 'planned' }),
    vihar({ id: 'v3', title: 'Old Yatra', destination: 'Mumbai', status: 'completed' }),
  ];

  it('matches the title or either route city, case-insensitively', () => {
    expect(filterVihars(vihars, { query: 'pune', status: 'all' }).map(item => item.id)).toEqual(['v2']);
    expect(filterVihars(vihars, { query: '  YATRA ', status: 'all' }).map(item => item.id)).toEqual(['v1', 'v2', 'v3']);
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
