const START_SLOTS = ['morning', 'afternoon', 'evening'];
const day = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
function field(value, label, max = 100) {
  check(typeof value === 'string' && value.trim() && value.length <= max, 'Check ' + label + '.');
  return value.trim();
}
function fieldId(value) {
  check(typeof value === 'string' && value.length <= 100, 'Choose a Vihar.');
  return value;
}
function trimId(value, message) {
  check(typeof value === 'string' && value.trim() && value.length <= 100, message);
  return value.trim();
}
function optionalText(value, label, max) {
  if (value === undefined || value === null) return null;
  check(typeof value === 'string', 'Check ' + label + '.');
  return value.trim() ? field(value, label, max) : null;
}
function parseIsoDate(date) {
  check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date), 'Enter valid dates in YYYY-MM-DD format.');
  const ms = Date.parse(date);
  check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date, 'Enter valid dates in YYYY-MM-DD format.');
  return ms;
}
function optionalName(value, message) {
  if (value === undefined || value === null) return '';
  check(typeof value === 'string' && value.length <= 150, message);
  return value.trim();
}
function optionalCount(value, message) {
  if (value === undefined || value === null || value === '') return null;
  const valid = typeof value === 'number' ||
    (typeof value === 'string' && /^\s*\d+\s*$/.test(value));
  const parsed = valid ? Number(value) : NaN;
  check(Number.isInteger(parsed) && parsed >= 1 && parsed <= 500, message);
  return parsed;
}
function viharData(data, sanghs, editing = false, today = day()) {
  const { startDate, endDate, sanghId } = data;
  const startMs = parseIsoDate(startDate);
  const endMs = parseIsoDate(endDate);
  check(endDate >= startDate && (editing || endDate >= today), 'The end date must be today or later and on or after the start date.');
  check(sanghs.some(s => s.id === sanghId && s.status === 'approved'), 'Choose a Sangh.');
  const title = field(data.title, 'the Vihar name', 150);
  const sadhuName = optionalName(data.sadhuName, 'Check the Sadhu name.');
  const sadhuCount = optionalCount(data.sadhuCount, 'Enter the number of Sadhus (1–500).');
  const sadhviName = optionalName(data.sadhviName, 'Check the Sadhvi name.');
  const sadhviCount = optionalCount(data.sadhviCount, 'Enter the number of Sadhvis (1–500).');
  let startSlot = '';
  if (data.startSlot !== undefined && data.startSlot !== null && data.startSlot !== '') {
    check(typeof data.startSlot === 'string', 'Choose Morning, Afternoon or Evening for Vihar start time.');
    const slot = data.startSlot.trim().toLowerCase();
    check(START_SLOTS.includes(slot), 'Choose Morning, Afternoon or Evening for Vihar start time.');
    startSlot = slot;
  }
  let schedule;
  if (startSlot) {
    if (data.schedule === undefined || data.schedule === null) {
      schedule = '';
    } else {
      check(typeof data.schedule === 'string' && data.schedule.length <= 1500, 'Check the meeting time and location.');
      schedule = data.schedule.trim();
    }
  } else {
    schedule = field(data.schedule, 'the meeting time and location', 1500);
  }
  let routeNote = '';
  if (data.routeNote !== undefined && data.routeNote !== null) {
    check(typeof data.routeNote === 'string' && data.routeNote.length <= 1500, 'Check the route notes.');
    routeNote = data.routeNote.trim();
  }
  const startCity = field(data.startCity, 'the starting city');
  check(Array.isArray(data.routeSegments) && data.routeSegments.length > 0 && data.routeSegments.length <= 100, 'Add a route.');
  let destination = optionalText(data.startPlace, 'the starting point') || startCity;
  let distanceKm = 0;
  const routeSegments = data.routeSegments.map((segment, index) => {
    const from = destination;
    const to = field(segment?.to, 'the destination for day ' + (index + 1));
    const km = typeof segment.km === 'number' || typeof segment.km === 'string'
      ? Number(segment.km) : NaN;
    check(Number.isFinite(km) && km > 0 && km <= 10000, 'Enter a positive distance for day ' + (index + 1) + '.');
    distanceKm += km;
    destination = to;
    const pins = segment.pins;
    if (pins !== undefined) {
      check(Array.isArray(pins) && pins.length === 2 && pins.every(p =>
        Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
        Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180), 'Check the map pins.');
    }
    return { day: index + 1, from, to, km, ...(pins && { pins }) };
  });
  check(routeSegments.length <= 1 + (endMs - startMs) / 86400000, 'The route has more days than the date range.');
  return { title, startDate, endDate, sanghId, sadhuName, sadhuCount, sadhviName, sadhviCount, startSlot, schedule, routeNote, startCity, destination,
    distanceKm: Number(distanceKm.toFixed(2)), routeSegments };
}

export { START_SLOTS, day, check, field, fieldId, trimId, optionalText, viharData };
