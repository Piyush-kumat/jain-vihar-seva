import type { Attendance, Registration, User, Vihar } from '../api/schemas';

export type ViharStatus = 'planned' | 'active' | 'completed';

export type StatusFilter = ViharStatus | 'all';

export type Participant = {
  user: User;
  isOrganiser: boolean;
  hasVerifiedAttendance: boolean;
  hasCheckIn: boolean;
};

export function canManageParticipants(role: string): boolean {
  return role === 'Super Admin' || role === 'State Admin';
}

export function countRegistrationsByVihar(registrations: Registration[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const registration of registrations) {
    counts.set(registration.viharId, (counts.get(registration.viharId) ?? 0) + 1);
  }
  return counts;
}

export function participantsFor(
  vihar: Vihar,
  registrations: Registration[],
  users: User[],
  attendance: Attendance[],
): Participant[] {
  const userById = new Map(users.map(user => [user.id, user]));
  const attendanceByUser = new Map<string, { hasCheckIn: boolean; hasVerifiedAttendance: boolean }>();

  for (const record of attendance) {
    if (record.viharId !== vihar.id) continue;
    const entry = attendanceByUser.get(record.userId) ?? { hasCheckIn: false, hasVerifiedAttendance: false };
    entry.hasCheckIn = true;
    if (record.verified) entry.hasVerifiedAttendance = true;
    attendanceByUser.set(record.userId, entry);
  }

  const seen = new Set<string>();
  const participants: Participant[] = [];

  for (const registration of registrations) {
    if (registration.viharId !== vihar.id) continue;
    if (seen.has(registration.userId)) continue;
    seen.add(registration.userId);

    const user = userById.get(registration.userId);
    if (!user) continue;

    const flags = attendanceByUser.get(user.id);
    participants.push({
      user,
      isOrganiser: Boolean(vihar.createdBy && vihar.createdBy === user.id),
      hasVerifiedAttendance: flags?.hasVerifiedAttendance ?? false,
      hasCheckIn: flags?.hasCheckIn ?? false,
    });
  }

  return participants.sort((a, b) => {
    if (a.isOrganiser !== b.isOrganiser) return a.isOrganiser ? -1 : 1;
    return a.user.name.localeCompare(b.user.name);
  });
}

export function indiaToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

// The API already sends a derived status; fall back to the dates so the UI
// stays correct against either the pilot server or the D1 Worker.
export function statusOf(vihar: Vihar, today = indiaToday()): ViharStatus {
  const status = vihar.status?.toLowerCase();
  if (status === 'completed' || Boolean(vihar.completedAt?.trim())) return 'completed';
  if (status === 'active' || status === 'planned') return status;
  if (vihar.endDate < today) return 'completed';
  if (vihar.startDate <= today) return 'active';
  return 'planned';
}

export const viharStatus = statusOf;

export function canReopenVihar(vihar: Vihar, today = indiaToday()): boolean {
  return Boolean(vihar.completedAt?.trim()) && vihar.endDate >= today;
}

export function participantCount(
  vihar: Vihar,
  registrationsOrCounts: Registration[] | ReadonlyMap<string, number>,
): number {
  if (typeof vihar.participants === 'number') return vihar.participants;
  if (!Array.isArray(registrationsOrCounts)) {
    return registrationsOrCounts.get(vihar.id) ?? 0;
  }
  let count = 0;
  for (const registration of registrationsOrCounts) {
    if (registration.viharId === vihar.id) count += 1;
  }
  return count;
}

export function routeOf(vihar: Vihar): string {
  const places = [vihar.startCity, vihar.destination].filter((place): place is string => Boolean(place));
  const route = places.length === 2 ? `${places[0]} → ${places[1]}` : places[0] ?? 'Route not set';
  return vihar.distanceKm ? `${route} · ${vihar.distanceKm} km` : route;
}

const START_SLOT_LABELS: Record<string, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export function formatStartSlot(slot?: string | null): string | null {
  const normalized = slot?.trim().toLowerCase();
  if (!normalized) return null;
  return START_SLOT_LABELS[normalized] ?? null;
}

function formatMonasticSummary(
  name: string | null | undefined,
  count: number | null | undefined,
  singularLabel: string,
  pluralLabel: string,
): string | null {
  const parts: string[] = [];
  const trimmed = name?.trim();
  if (trimmed) parts.push(trimmed);
  if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
    parts.push(count === 1 ? `1 ${singularLabel}` : `${count} ${pluralLabel}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function formatSadhuSummary(vihar: Pick<Vihar, 'sadhuName' | 'sadhuCount'>): string | null {
  return formatMonasticSummary(vihar.sadhuName, vihar.sadhuCount, 'Sadhu', 'Sadhus');
}

export function formatSadhviSummary(vihar: Pick<Vihar, 'sadhviName' | 'sadhviCount'>): string | null {
  return formatMonasticSummary(vihar.sadhviName, vihar.sadhviCount, 'Sadhvi', 'Sadhvis');
}

export function filterVihars(
  vihars: Vihar[],
  { query, status }: { query: string; status: StatusFilter },
): Vihar[] {
  const needle = query.trim().toLowerCase();
  const today = indiaToday();
  return vihars.filter(vihar => {
    if (status !== 'all' && statusOf(vihar, today) !== status) return false;
    if (!needle) return true;
    return [
      vihar.title,
      vihar.startCity,
      vihar.destination,
      vihar.sadhuName,
      vihar.sadhviName,
      formatStartSlot(vihar.startSlot),
    ].some(value => value?.toLowerCase().includes(needle));
  });
}

export type ViharSummary = Record<ViharStatus, number> & {
  total: number;
  participants: number;
};

export function summarize(
  vihars: Vihar[],
  registrations: Registration[],
  registrationCounts?: ReadonlyMap<string, number>,
): ViharSummary {
  const summary: ViharSummary = { total: vihars.length, active: 0, planned: 0, completed: 0, participants: 0 };
  const today = indiaToday();
  const counts = registrationCounts ?? countRegistrationsByVihar(registrations);
  for (const vihar of vihars) {
    summary[statusOf(vihar, today)] += 1;
    summary.participants += participantCount(vihar, counts);
  }
  return summary;
}

export function formatDate(iso: string): string {
  const date = new Date(iso + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDates(vihar: Vihar): string {
  const start = formatDate(vihar.startDate);
  const end = formatDate(vihar.endDate);
  return start === end ? start : `${start} – ${end}`;
}
