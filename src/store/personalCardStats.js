// Route distances are scheduled per day. Attendance identifies which of those
// days can be credited to the member. Both dates are local calendar dates.
export function personalCardStats(vihar, userAttendance, viharsById) {
  const walkingDates = new Set();
  const previous = new Set();
  for (const record of userAttendance) {
    if (!record.verified || !record.date) continue;
    if (record.viharId === vihar.id) {
      if (record.date >= vihar.startDate && record.date <= vihar.endDate) walkingDates.add(record.date);
      continue;
    }
    const other = viharsById.get(record.viharId);
    if (other?.status !== 'completed' || record.date >= vihar.startDate) continue;
    const completedMs = Date.parse(other.completedAt);
    const markedDay = Number.isFinite(completedMs)
      ? new Date(completedMs + 330 * 60000).toISOString().slice(0, 10)
      : null;
    if (other.endDate < vihar.startDate || (markedDay && markedDay < vihar.startDate)) {
      previous.add(record.viharId);
    }
  }
  const walkingDays = [...walkingDates].sort().reverse().map(date => {
    const day = 1 + (Date.parse(date) - Date.parse(vihar.startDate)) / 86400000;
    const segment = vihar.routeSegments?.find(segment => Number(segment.day) === day);
    const km = Number(segment?.km ?? (vihar.startDate === vihar.endDate ? vihar.distanceKm : null));
    return { date, km: Number.isFinite(km) && km > 0 ? km : null };
  });
  return { previousCount: previous.size, walkingDays };
}
