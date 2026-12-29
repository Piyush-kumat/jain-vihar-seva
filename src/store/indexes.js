// Single O(N) pass state indexing for Vihar Hub.
// Replaces repeated linear O(N*M) array scans across screens with O(1) Map/Set lookups
// and pre-filtered collections, computed once per snapshot reference.

const EMPTY_ARRAY = Object.freeze([]);
const SADHVI_NAME_RE = /sadh[vw]i|mahasati|aryika|साध्वी|महासती|आर्यिका/i;

export function isSadhviSaint(saint) {
  const category = typeof saint?.category === 'string' ? saint.category.trim().toLowerCase() : '';
  if (category === 'sadhvi') return true;
  if (category === 'sadhu') return false;
  return SADHVI_NAME_RE.test(String(saint?.name || ''));
}

export const EMPTY_INDEXES = Object.freeze({
  usersById: new Map(),
  sanghsById: new Map(),
  viharsById: new Map(),
  registeredKeys: new Set(),
  regsByVihar: new Map(),
  regsByUser: new Map(),
  attByVihar: new Map(),
  attByUser: new Map(),
  attUsersByVihar: new Map(),
  attByViharUserDate: new Map(),
  verifiedViharUserKeys: new Set(),
  viharCountsMap: new Map(),
  userCountsMap: new Map(),
  uniqueAttPairCount: 0,
  approvedVihars: EMPTY_ARRAY,
  approvedSaints: EMPTY_ARRAY,
  approvedSadhuSaints: EMPTY_ARRAY,
  approvedSadhviSaints: EMPTY_ARRAY,
  approvedSanghs: EMPTY_ARRAY,
});

function pushToMapList(map, key, item) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(item);
}

function getOrCreateCounts(map, key) {
  let entry = map.get(key);
  if (!entry) {
    entry = { registered: 0, attended: 0 };
    map.set(key, entry);
  }
  return entry;
}

export function buildStateIndexes(state) {
  if (!state || typeof state !== 'object') return EMPTY_INDEXES;

  const usersById = new Map();
  const sanghsById = new Map();
  const viharsById = new Map();
  const registeredKeys = new Set();
  const regsByVihar = new Map();
  const regsByUser = new Map();
  const attByVihar = new Map();
  const attByUser = new Map();
  const attUsersByVihar = new Map();
  const attByViharUserDate = new Map();
  const verifiedViharUserKeys = new Set();
  const viharCountsMap = new Map();
  const userCountsMap = new Map();
  const approvedVihars = [];
  const approvedSaints = [];
  const approvedSadhuSaints = [];
  const approvedSadhviSaints = [];
  const approvedSanghs = [];
  let uniqueAttPairCount = 0;

  const users = Array.isArray(state.users) ? state.users : EMPTY_ARRAY;
  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    if (!u || u.id == null) continue;
    usersById.set(u.id, u);
    userCountsMap.set(u.id, { registered: 0, attended: 0 });
  }

  const sanghs = Array.isArray(state.sanghs) ? state.sanghs : EMPTY_ARRAY;
  for (let i = 0; i < sanghs.length; i++) {
    const sg = sanghs[i];
    if (!sg) continue;
    if (sg.id != null) sanghsById.set(sg.id, sg);
    if (sg.status === 'approved') approvedSanghs.push(sg);
  }

  const vihars = Array.isArray(state.vihars) ? state.vihars : EMPTY_ARRAY;
  for (let i = 0; i < vihars.length; i++) {
    const v = vihars[i];
    if (!v) continue;
    if (v.id != null) {
      viharsById.set(v.id, v);
      viharCountsMap.set(v.id, { registered: 0, attended: 0 });
    }
    if (v.approvalStatus === 'approved') approvedVihars.push(v);
  }

  const saints = Array.isArray(state.saints) ? state.saints : EMPTY_ARRAY;
  for (let i = 0; i < saints.length; i++) {
    const st = saints[i];
    if (!st) continue;
    if (!st.status || st.status === 'approved') {
      approvedSaints.push(st);
      const name = String(st.name || '').trim();
      if (name) {
        if (isSadhviSaint(st)) approvedSadhviSaints.push(st);
        else approvedSadhuSaints.push(st);
      }
    }
  }

  const registrations = Array.isArray(state.registrations) ? state.registrations : EMPTY_ARRAY;
  for (let i = 0; i < registrations.length; i++) {
    const r = registrations[i];
    if (!r || r.viharId == null || r.userId == null) continue;
    registeredKeys.add(`${r.viharId}:${r.userId}`);
    pushToMapList(regsByVihar, r.viharId, r);
    pushToMapList(regsByUser, r.userId, r);
    getOrCreateCounts(viharCountsMap, r.viharId).registered += 1;
    getOrCreateCounts(userCountsMap, r.userId).registered += 1;
  }

  const attendance = Array.isArray(state.attendance) ? state.attendance : EMPTY_ARRAY;
  for (let i = 0; i < attendance.length; i++) {
    const a = attendance[i];
    if (!a || a.viharId == null || a.userId == null) continue;
    pushToMapList(attByVihar, a.viharId, a);
    pushToMapList(attByUser, a.userId, a);
    if (a.date != null) {
      const dateKey = `${a.viharId}:${a.userId}:${a.date}`;
      const existing = attByViharUserDate.get(dateKey);
      if (!existing || (!existing.verified && a.verified)) {
        attByViharUserDate.set(dateKey, a);
      }
    }

    if (!a.verified) continue;
    verifiedViharUserKeys.add(`${a.viharId}:${a.userId}`);
    let userSet = attUsersByVihar.get(a.viharId);
    if (!userSet) {
      userSet = new Set();
      attUsersByVihar.set(a.viharId, userSet);
    }
    if (!userSet.has(a.userId)) {
      userSet.add(a.userId);
      uniqueAttPairCount += 1;
      getOrCreateCounts(userCountsMap, a.userId).attended += 1;
      getOrCreateCounts(viharCountsMap, a.viharId).attended += 1;
    }
  }

  return {
    usersById,
    sanghsById,
    viharsById,
    registeredKeys,
    regsByVihar,
    regsByUser,
    attByVihar,
    attByUser,
    attUsersByVihar,
    attByViharUserDate,
    verifiedViharUserKeys,
    viharCountsMap,
    userCountsMap,
    uniqueAttPairCount,
    approvedVihars,
    approvedSaints,
    approvedSadhuSaints,
    approvedSadhviSaints,
    approvedSanghs,
  };
}

// Keep daily records intact. A registration with no check-in still belongs in history.
export function personalHistory(indexes, userId) {
  const rows = [...(indexes.attByUser.get(userId) || [])];
  const seen = new Set(rows.map(row => row.viharId));
  for (const {viharId} of indexes.regsByUser.get(userId) || []) {
    const vihar = indexes.viharsById.get(viharId);
    if (!vihar || seen.has(viharId)) continue;
    seen.add(viharId);
    rows.push({
      id: 'registration:' + viharId, viharId, userId, date: vihar.startDate,
      registrationOnly: true, ended: vihar.status === 'completed',
    });
  }
  return rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
