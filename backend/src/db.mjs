import { day } from './rules.mjs';
import { measure } from './middleware/timing.mjs';

export const ROLES = {
  super_admin: 'Super Admin',
  state_admin: 'State Admin',
  city_coordinator: 'City Coordinator',
  sangh_coordinator: 'Sangh Coordinator',
  vihar_sevak: 'Vihar Sevak',
  general_user: 'General User',
};

export const isAdmin = role => role === 'super_admin' || role === 'state_admin';

export const makeSql = db => (query, ...args) =>
  args.length ? db.prepare(query).bind(...args) : db.prepare(query);

export const makeStateTag = (userId, version, today) =>
  `"${userId}-${version}-${today}"`;

const stripWeak = tag => (tag.startsWith('W/') ? tag.slice(2) : tag);

/**
 * RFC 9110 §13.1.2 If-None-Match evaluator (weak comparison):
 * supports `*`, comma-separated entity-tags, and `W/` weak prefix.
 */
export function matchesIfNoneMatch(header, etag) {
  if (typeof header !== 'string' || !etag) return false;
  const trimmed = header.trim();
  if (!trimmed) return false;
  if (trimmed === '*') return true;
  const target = stripWeak(etag.trim());
  let i = 0;
  while (i < trimmed.length) {
    while (i < trimmed.length && (trimmed[i] === ',' || trimmed[i] === ' ' || trimmed[i] === '\t')) i++;
    if (i >= trimmed.length) break;
    const start = i;
    let inQuotes = false;
    while (i < trimmed.length && (inQuotes || trimmed[i] !== ',')) {
      if (trimmed[i] === '"') inQuotes = !inQuotes;
      i++;
    }
    const candidate = trimmed.slice(start, i).trim();
    if (candidate === '*' || stripWeak(candidate) === target) return true;
  }
  return false;
}

export async function readRevision(db) {
  return db.prepare('SELECT version FROM app_revision WHERE id = 1').first();
}

/**
 * Covering-index metadata probe against idx_vihar_photos_meta (vihar_id, uploaded_at).
 * Reads zero BLOB overflow pages on 304 Not Modified and stays safe before 0009 is applied.
 */
export async function probePhotoMeta(db, viharId) {
  return db
    .prepare(
      `SELECT vp.uploaded_at
       FROM (SELECT ? AS id) q
       JOIN vihar_photos vp ON vp.vihar_id = q.id AND vp.uploaded_at > ''`,
    )
    .bind(viharId)
    .first();
}

export async function fetchPhoto(db, viharId) {
  return db
    .prepare('SELECT mime, bytes, uploaded_at FROM vihar_photos WHERE vihar_id = ?')
    .bind(viharId)
    .first();
}

export async function probeUserPhotoMeta(db, userId) {
  return db
    .prepare(
      `SELECT up.uploaded_at
       FROM (SELECT ? AS id) q
       JOIN user_photos up ON up.user_id = q.id AND up.uploaded_at > ''`,
    )
    .bind(userId)
    .first();
}

export async function fetchUserPhoto(db, userId) {
  return db
    .prepare('SELECT mime, bytes, uploaded_at FROM user_photos WHERE user_id = ?')
    .bind(userId)
    .first();
}

export async function probeSaintPhotoMeta(db, saintId) {
  return db
    .prepare(
      `SELECT sp.uploaded_at
       FROM (SELECT ? AS id) q
       JOIN saint_photos sp ON sp.saint_id = q.id AND sp.uploaded_at > ''`,
    )
    .bind(saintId)
    .first();
}

export async function fetchSaintPhoto(db, saintId) {
  return db
    .prepare('SELECT mime, bytes, uploaded_at FROM saint_photos WHERE saint_id = ?')
    .bind(saintId)
    .first();
}

export async function fetchPublicViharSummary(db, viharId, today = day()) {
  const row = await db
    .prepare(
      `SELECT v.id, v.title, v.start_city AS startCity, v.destination,
         v.start_date AS startDate, v.end_date AS endDate,
         v.distance_km AS distanceKm,
         v.sadhu_name AS sadhuName, v.sadhu_count AS sadhuCount,
         v.sadhvi_name AS sadhviName, v.sadhvi_count AS sadhviCount,
         v.start_slot AS startSlot,
         v.status AS storedStatus, v.completed_at AS completedAt,
         sg.name AS sanghName
       FROM vihars v
       LEFT JOIN sanghs sg ON sg.id = v.sangh_id
       WHERE v.id = ? AND v.approval_status = 'approved' AND v.status != 'cancelled'`,
    )
    .bind(viharId)
    .first();
  if (!row) return null;
  const completedAt = row.completedAt || null;
  const status =
    row.storedStatus === 'completed' || completedAt
      ? 'completed'
      : row.endDate < today
        ? 'completed'
        : row.startDate <= today
          ? 'active'
          : 'planned';
  return {
    id: row.id,
    title: row.title,
    startCity: row.startCity,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    distanceKm: row.distanceKm,
    sadhuName: row.sadhuName || '',
    sadhuCount: row.sadhuCount ?? null,
    sadhviName: row.sadhviName || '',
    sadhviCount: row.sadhviCount ?? null,
    startSlot: row.startSlot || '',
    status,
    completedAt,
    sanghName: row.sanghName || '',
  };
}

export async function snapshot(db, actor, today = day()) {
  const sql = makeSql(db);
  const privileged = isAdmin(actor.role);

  const usersStmt = privileged
    ? sql(
      `SELECT u.id, u.name, u.city, u.mobile, u.role, u.status,
         up.uploaded_at AS avatarVersion,
         r.reference AS accountRef,
         u.state, u.created_at AS joinedAt, p.last_sign_in AS lastSignIn
       FROM users u
       LEFT JOIN user_photos up ON up.user_id = u.id AND up.uploaded_at > ''
       LEFT JOIN account_refs r ON r.user_id = u.id AND r.user_id = ?
       LEFT JOIN account_passwords p ON p.user_id = u.id
       WHERE u.status = 'approved'`,
      actor.id,
    )
    : sql(
      `SELECT u.id, u.name, u.city, u.mobile, u.role, u.status,
         up.uploaded_at AS avatarVersion,
         r.reference AS accountRef,
         CASE WHEN u.id = ? THEN u.state END AS state,
         CASE WHEN u.id = ? THEN u.created_at END AS joinedAt,
         p.last_sign_in AS lastSignIn
       FROM users u
       LEFT JOIN user_photos up ON up.user_id = u.id AND up.uploaded_at > ''
       LEFT JOIN account_refs r ON r.user_id = u.id AND r.user_id = ?
       LEFT JOIN account_passwords p ON p.user_id = u.id AND p.user_id = ?
       WHERE u.status = 'approved'`,
      actor.id,
      actor.id,
      actor.id,
      actor.id,
    );

  const registrationsStmt = privileged
    ? sql('SELECT id, vihar_id AS viharId, user_id AS userId, created_at AS createdAt FROM registrations')
    : sql(
      'SELECT id, vihar_id AS viharId, user_id AS userId, created_at AS createdAt FROM registrations WHERE user_id = ?',
      actor.id,
    );

  const attendanceStmt = privileged
    ? sql('SELECT id, vihar_id AS viharId, user_id AS userId, date, verified, punctual FROM attendance ORDER BY date DESC')
    : sql(
      'SELECT id, vihar_id AS viharId, user_id AS userId, date, verified, punctual FROM attendance WHERE user_id = ? ORDER BY date DESC',
      actor.id,
    );

  const batch = await db.batch([
    usersStmt,
    sql(
      `SELECT v.id, v.title, COALESCE(rc.participants, 0) AS participants,
         v.sangh_id AS sanghId, v.start_city AS startCity, v.destination,
         v.start_date AS startDate, v.end_date AS endDate,
         v.status AS storedStatus, v.completed_at AS completedAt, v.completed_by AS completedBy,
         v.approval_status AS approvalStatus, v.distance_km AS distanceKm,
         v.schedule, v.route_note AS routeNote,
         v.sadhu_name AS sadhuName, v.sadhu_count AS sadhuCount,
         v.sadhvi_name AS sadhviName, v.sadhvi_count AS sadhviCount,
         v.start_slot AS startSlot, v.created_by AS createdBy,
         vp.uploaded_at AS photoVersion
       FROM vihars v
       LEFT JOIN (SELECT vihar_id, count(*) AS participants FROM registrations GROUP BY vihar_id) rc
         ON rc.vihar_id = v.id
       LEFT JOIN vihar_photos vp
         ON vp.vihar_id = v.id AND vp.uploaded_at > ''
       WHERE v.approval_status = 'approved' AND v.status != 'cancelled'
       ORDER BY v.start_date DESC`,
    ),
    sql(
      `SELECT r.vihar_id AS viharId, r.day_number AS day, r.from_city AS "from",
         r.to_city AS "to", r.distance_km AS km, r.pins
       FROM routes r
       JOIN vihars v ON v.id = r.vihar_id
       WHERE v.approval_status = 'approved' AND v.status != 'cancelled'
       ORDER BY v.id, r.day_number`,
    ),
    registrationsStmt,
    attendanceStmt,
    sql('SELECT id, title, body, created_at AS createdAt, created_by AS createdBy, audience FROM notifications WHERE is_public = 1 ORDER BY created_at DESC'),
    sql("SELECT id, name, city, state, coordinator, status FROM sanghs WHERE status = 'approved'"),
    sql(
      `SELECT s.id, s.name, s.category, s.order_name AS "order", s.city, s.note, s.status,
         sp.uploaded_at AS photoVersion
       FROM saints s
       LEFT JOIN saint_photos sp ON sp.saint_id = s.id AND sp.uploaded_at > ''
       WHERE s.status = 'approved'`,
    ),
    sql(
      `SELECT user_id AS userId,
         count(*) AS annual,
         sum(CASE WHEN date >= ? THEN 1 ELSE 0 END) AS monthly
       FROM (
         SELECT DISTINCT user_id, date
         FROM attendance
         WHERE verified = 1 AND date >= ? AND date <= ?
       )
       GROUP BY user_id`,
      today.slice(0, 7) + '-01',
      today.slice(0, 4) + '-01-01',
      today,
    ),
    sql(
      `SELECT r.vihar_id AS viharId, r.user_id AS userId
       FROM registrations r
       JOIN users u ON u.id = r.user_id
       JOIN vihars v ON v.id = r.vihar_id
       WHERE u.status = 'approved'
         AND v.approval_status = 'approved'
         AND v.status != 'cancelled'
       ORDER BY r.vihar_id, r.created_at, r.user_id`,
    ),
    sql(
      `SELECT DISTINCT a.vihar_id AS viharId, a.user_id AS userId
       FROM attendance a
       JOIN users u ON u.id = a.user_id
       JOIN vihars v ON v.id = a.vihar_id
       WHERE a.verified = 1
         AND u.status = 'approved'
         AND v.approval_status = 'approved'
         AND v.status != 'cancelled'
       ORDER BY a.vihar_id, a.user_id`,
    ),
    sql('SELECT version FROM app_revision WHERE id = 1'),
  ]);

  const [
    users,
    vihars,
    routes,
    registrations,
    attendance,
    announcements,
    sanghs,
    saints,
    rankings,
    viharRegistrations,
    viharPresent,
    revisionRows,
  ] = batch.map(x => x.results);

  for (const u of users) {
    u.role = ROLES[u.role];
    if (u.accountRef === undefined) u.accountRef = null;
    if (u.mobile === undefined) u.mobile = null;
    if (u.state === undefined) u.state = null;
    if (u.joinedAt === undefined) u.joinedAt = null;
    if (u.lastSignIn === undefined) u.lastSignIn = null;
    if (u.avatarVersion === undefined) u.avatarVersion = null;
  }
  for (const s of saints) {
    s.category = s.category || 'sadhu';
    if (s.photoVersion === undefined) s.photoVersion = null;
  }
  for (const a of attendance) {
    a.punctual = Boolean(a.punctual);
    a.verified = Boolean(a.verified);
  }
  const byId = new Map();
  for (const v of vihars) {
    if (v.storedStatus === 'completed' || v.completedAt) {
      v.status = 'completed';
    } else {
      v.status = v.endDate < today ? 'completed' : v.startDate <= today ? 'active' : 'planned';
    }
    delete v.storedStatus;
    v.completedAt = v.completedAt || null;
    v.completedBy = v.completedBy || null;
    v.routeSegments = [];
    v.registeredUserIds = [];
    v.presentUserIds = [];
    byId.set(v.id, v);
  }
  for (const { viharId, pins, ...segment } of routes) {
    if (pins) segment.pins = JSON.parse(pins);
    byId.get(viharId)?.routeSegments.push(segment);
  }
  for (const { viharId, userId } of viharRegistrations) {
    byId.get(viharId)?.registeredUserIds.push(userId);
  }
  for (const { viharId, userId } of viharPresent) {
    byId.get(viharId)?.presentUserIds.push(userId);
  }

  const version = revisionRows[0]?.version ?? actor.version;
  const etag = makeStateTag(actor.id, version, today);
  return {
    data: {
      currentUserId: actor.id,
      state: { users, vihars, registrations, attendance, announcements, sanghs, saints, rankings },
    },
    version,
    etag,
  };
}

export async function snapshotResponse(c, actor, extra = {}) {
  const today = c.get('today') || day();
  const snap = await measure(c, 'db', () => snapshot(c.env.DB, actor, today));
  return c.json(
    { ...snap.data, ...extra },
    200,
    {
      'Cache-Control': 'private, no-store',
      ETag: snap.etag,
    },
  );
}
