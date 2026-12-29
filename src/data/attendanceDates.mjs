// Dates are local calendar days in India. Early completion closes later route days.
export function lastAttendanceDate(endDate, completedAt, today) {
  const completed = completedAt
    ? new Date(Date.parse(completedAt) + 330 * 60000).toISOString().slice(0, 10)
    : today;
  return [endDate, completed, today].sort()[0];
}

export function validAttendanceDate(date, start, end, completedAt, today) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date &&
    date >= start && date <= lastAttendanceDate(end, completedAt, today);
}
