export function normalizeCity(value) {
  return typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

export function matchesStartCity(profileCity, startCity) {
  const city = normalizeCity(profileCity);
  return city.length > 0 && city === normalizeCity(startCity);
}
