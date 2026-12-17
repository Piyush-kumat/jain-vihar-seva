import type { Registration, Vihar } from '../api/schemas';

export type ViharStatus = 'planned' | 'active' | 'completed';

export type StatusFilter = ViharStatus | 'all';

export function indiaToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

// The API already sends a derived status; fall back to the dates so the UI
// stays correct against either the pilot server or the D1 Worker.
export function statusOf(vihar: Vihar, today = indiaToday()): ViharStatus {
  const status = vihar.status?.toLowerCase();
  if (status === 'active' || status === 'planned' || status === 'completed') return status;
  if (vihar.endDate < today) return 'completed';
  if (vihar.startDate <= today) return 'active';
  return 'planned';
}

export function participantCount(vihar: Vihar, registrations: Registration[]): number {
  if (typeof vihar.participants === 'number') return vihar.participants;
  return registrations.filter(registration => registration.viharId === vihar.id).length;
}

export function routeOf(vihar: Vihar): string {
  const places = [vihar.startCity, vihar.destination].filter((place): place is string => Boolean(place));
  const route = places.length === 2 ? `${places[0]} → ${places[1]}` : places[0] ?? 'Route not set';
  return vihar.distanceKm ? `${route} · ${vihar.distanceKm} km` : route;
}

export function filterVihars(
  vihars: Vihar[],
  { query, status }: { query: string; status: StatusFilter },
): Vihar[] {
  const needle = query.trim().toLowerCase();
  return vihars.filter(vihar => {
    if (status !== 'all' && statusOf(vihar) !== status) return false;
    if (!needle) return true;
    return [vihar.title, vihar.startCity, vihar.destination]
      .some(value => value?.toLowerCase().includes(needle));
  });
}

export type ViharSummary = Record<ViharStatus, number> & {
  total: number;
  participants: number;
};

export function summarize(vihars: Vihar[], registrations: Registration[]): ViharSummary {
  const summary: ViharSummary = { total: vihars.length, active: 0, planned: 0, completed: 0, participants: 0 };
  for (const vihar of vihars) {
    summary[statusOf(vihar)] += 1;
    summary.participants += participantCount(vihar, registrations);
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
