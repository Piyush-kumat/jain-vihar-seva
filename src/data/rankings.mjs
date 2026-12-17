// Competition ranking: equal totals share a place, e.g. 1, 2, 2, 4.
export function rankSevaks({ users, rankings, attendance }, roles, period, today) {
  const totals = new Map((rankings || []).map(row => [row.userId, row[period]]));
  if (!rankings) {
    const prefix = today.slice(0, period === 'monthly' ? 7 : 4);
    const days = new Map();
    for (const { verified, date, userId } of attendance) {
      if (!verified || date > today || !date.startsWith(prefix)) continue;
      if (!days.has(userId)) days.set(userId, new Set());
      days.get(userId).add(date);
    }
    for (const [id, dates] of days) totals.set(id, dates.size);
  }
  let rank = 0;
  return users.filter(u => u.status === 'approved' && roles.includes(u.role))
    .map(user => ({ user, attendanceCount: totals.get(user.id) || 0 }))
    .sort((a,b) => b.attendanceCount - a.attendanceCount || a.user.name.localeCompare(b.user.name))
    .map((entry,i,rows) => {
      if (entry.attendanceCount !== rows[i-1]?.attendanceCount) rank = i + 1;
      return { ...entry, rank: entry.attendanceCount ? rank : '—' };
    });
}
