// Competition ranking: equal totals share a place, e.g. 1, 2, 2, 4.
const nameCollator = new Intl.Collator();

export function rankSevaks({ users, rankings, attendance }, roles, period, today) {
  const roleSet = roles instanceof Set ? roles : new Set(roles);
  const eligible = [];
  const eligibleIds = new Set();
  for (const user of users) {
    if (user.status === 'approved' && roleSet.has(user.role)) {
      eligible.push(user);
      eligibleIds.add(user.id);
    }
  }
  if (eligible.length === 0) return [];

  const totals = new Map();
  if (rankings) {
    for (const row of rankings) {
      if (eligibleIds.has(row.userId)) totals.set(row.userId, row[period]);
    }
  } else {
    const prefix = today.slice(0, period === 'monthly' ? 7 : 4);
    const days = new Map();
    for (const { verified, date, userId } of attendance) {
      if (!verified || !eligibleIds.has(userId) || date > today || !date.startsWith(prefix)) continue;
      let dates = days.get(userId);
      if (!dates) {
        dates = new Set();
        days.set(userId, dates);
      }
      dates.add(date);
    }
    for (const [id, dates] of days) totals.set(id, dates.size);
  }

  const rows = eligible.map(user => ({
    user,
    attendanceCount: totals.get(user.id) || 0,
    rank: '—',
  }));
  rows.sort((a, b) => b.attendanceCount - a.attendanceCount || nameCollator.compare(a.user.name, b.user.name));
  let rank = 0;
  for (let i = 0; i < rows.length; i++) {
    const entry = rows[i];
    if (i === 0 || entry.attendanceCount !== rows[i - 1].attendanceCount) rank = i + 1;
    if (entry.attendanceCount) entry.rank = rank;
  }
  return rows;
}
