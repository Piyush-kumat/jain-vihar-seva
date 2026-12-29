import { validAttendanceDate } from '../../../src/data/attendanceDates.mjs';
import { matchesStartCity } from '../../../src/data/cities.mjs';
import { Hono } from 'hono';
import { makeSql, snapshotResponse } from '../db.mjs';
import { check, fieldId, trimId } from '../rules.mjs';
import { requireAdmin, requireAuth } from '../middleware/auth.mjs';
import { jsonBody } from '../middleware/body.mjs';
import { measure } from '../middleware/timing.mjs';

const uuid = () => crypto.randomUUID();
const participationRoutes = new Hono();

participationRoutes.post('/register', requireAuth, jsonBody(), async c => {
  const actor = c.get('actor');
  const body = c.get('body');
  const today = c.get('today');
  const db = c.env.DB;
  const sql = makeSql(db);

  const viharId = fieldId(body.viharId);
  const v = await measure(c, 'db', () =>
    sql(
      "SELECT id, start_city FROM vihars WHERE id = ? AND approval_status = 'approved' AND status NOT IN ('cancelled', 'completed') AND completed_at IS NULL AND end_date >= ?",
      viharId,
      today,
    ).first(),
  );
  check(v, 'This Vihar is no longer open.');

  check(matchesStartCity(actor.city, v.start_city), 'Your profile city must match the starting city.', 403);

  // Recheck both stored values at insert time in case the profile or route changed.
  const registration = await measure(c, 'db', () =>
    sql(
      `INSERT INTO registrations(id, vihar_id, user_id)
       SELECT ?, v.id, u.id FROM vihars v JOIN users u ON u.id = ?
       WHERE v.id = ? AND u.city = ? AND v.start_city = ? AND u.status = 'approved'
         AND v.approval_status = 'approved' AND v.status NOT IN ('cancelled', 'completed')
         AND v.completed_at IS NULL AND v.end_date >= ?
       RETURNING id`,
      uuid(), actor.id, v.id, actor.city, v.start_city, today,
    ).first(),
  );
  check(registration, 'This Vihar is no longer open.', 409);
  return snapshotResponse(c, actor);
});

participationRoutes.post('/register/withdraw', requireAuth, jsonBody(), async c => {
  const actor = c.get('actor');
  const body = c.get('body');
  const today = c.get('today');
  const db = c.env.DB;
  const sql = makeSql(db);

  const viharId = trimId(body.viharId, 'Choose a Vihar.');
  const [viharRes, regRes, verifiedRes] = await measure(c, 'db', () =>
    db.batch([
      sql(
        "SELECT id, created_by FROM vihars WHERE id = ? AND approval_status = 'approved' AND status NOT IN ('cancelled', 'completed') AND completed_at IS NULL AND end_date >= ?",
        viharId,
        today,
      ),
      sql('SELECT 1 FROM registrations WHERE vihar_id = ? AND user_id = ?', viharId, actor.id),
      sql(
        'SELECT 1 FROM attendance WHERE vihar_id = ? AND user_id = ? AND verified = 1',
        viharId,
        actor.id,
      ),
    ]),
  );
  const v = viharRes.results[0];
  check(v, 'This Vihar is no longer open.');
  check(regRes.results[0], 'You are not registered for this Vihar.', 404);
  check(!verifiedRes.results[0], 'You cannot withdraw after your attendance is verified.');

  await measure(c, 'db', () =>
    db.batch([
      sql('DELETE FROM attendance WHERE vihar_id = ? AND user_id = ?', v.id, actor.id),
      sql('DELETE FROM registrations WHERE vihar_id = ? AND user_id = ?', v.id, actor.id),
    ]),
  );
  return snapshotResponse(c, actor, { id: v.id });
});

participationRoutes.post(
  '/register/remove',
  requireAuth,
  requireAdmin('Only admins can remove participants.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const today = c.get('today');
    const db = c.env.DB;
    const sql = makeSql(db);

    const viharId = trimId(body.viharId, 'Choose a Vihar.');
    const targetId = trimId(body.userId, 'Choose a person.');
    const [viharRes, regRes] = await measure(c, 'db', () =>
      db.batch([
        sql(
          "SELECT id, end_date, status, completed_at, created_by FROM vihars WHERE id = ? AND approval_status = 'approved' AND status != 'cancelled'",
          viharId,
        ),
        sql('SELECT 1 FROM registrations WHERE vihar_id = ? AND user_id = ?', viharId, targetId),
      ]),
    );
    const v = viharRes.results[0];
    check(v, 'Vihar not found.', 404);
    check(v.end_date >= today && v.status !== 'completed' && !v.completed_at, 'This Vihar is no longer open.');
    check(v.created_by !== targetId, 'The organiser cannot be removed from their own Vihar.');
    check(regRes.results[0], 'This member is not registered for this Vihar.', 404);

    await measure(c, 'db', () =>
      db.batch([
        sql('DELETE FROM attendance WHERE vihar_id = ? AND user_id = ?', v.id, targetId),
        sql('DELETE FROM registrations WHERE vihar_id = ? AND user_id = ?', v.id, targetId),
      ]),
    );
    return snapshotResponse(c, actor, { id: v.id });
  },
);

participationRoutes.post('/attendance', requireAuth, jsonBody(), async c => {
  const actor = c.get('actor');
  const body = c.get('body');
  const today = c.get('today');
  const db = c.env.DB;
  const sql = makeSql(db);

  const viharId = fieldId(body.viharId);
  const [viharRes, regRes] = await measure(c, 'db', () =>
    db.batch([
      sql(
        "SELECT id, start_date FROM vihars WHERE id = ? AND approval_status = 'approved' AND status NOT IN ('cancelled', 'completed') AND completed_at IS NULL AND end_date >= ?",
        viharId,
        today,
      ),
      sql('SELECT 1 FROM registrations WHERE user_id = ? AND vihar_id = ?', actor.id, viharId),
    ]),
  );
  const v = viharRes.results[0];
  check(v, 'This Vihar is no longer open.');
  check(v.start_date <= today && regRes.results[0], 'Check in during a Vihar you have joined.');

  await measure(c, 'db', () =>
    sql('INSERT INTO attendance(id,vihar_id,user_id,date) VALUES(?,?,?,?)', uuid(), v.id, actor.id, today).run(),
  );
  return snapshotResponse(c, actor);
});

participationRoutes.post(
  '/attendance/admin',
  requireAuth,
  requireAdmin('Only admins can mark attendance.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const today = c.get('today');
    const db = c.env.DB;
    const sql = makeSql(db);

    check(typeof body.present === 'boolean', 'Choose whether to mark attendance.');
    const id = fieldId(body.viharId);
    check(typeof body.userId === 'string' && body.userId.length <= 100, 'Choose a person.');

    const [viharRes, regRes] = await measure(c, 'db', () =>
      db.batch([
        sql(
          `SELECT start_date,end_date,status,completed_at FROM vihars
           WHERE id = ? AND approval_status = 'approved' AND status != 'cancelled'`,
          id,
        ),
        sql(
          `SELECT 1 FROM registrations r
           JOIN users u ON u.id = r.user_id
           WHERE r.vihar_id = ? AND r.user_id = ? AND u.status = 'approved'`,
          id,
          body.userId,
        ),
      ]),
    );
    const v = viharRes.results[0];
    const date = body.date === undefined ? today : body.date;
    check(v && (body.date !== undefined || (v.status !== 'completed' && !v.completed_at)) &&
      validAttendanceDate(date, v.start_date, v.end_date, v.completed_at, today),
      'Attendance can only be marked during an active Vihar.');
    check(regRes.results[0], 'Only approved registered people can be marked.');

    if (body.present) {
      await measure(c, 'db', () =>
        sql(
          `INSERT INTO attendance(id,vihar_id,user_id,date,verified,verified_by,verified_at)
           VALUES(?,?,?,?,1,?,?) ON CONFLICT(vihar_id,user_id,date)
           DO UPDATE SET verified=1,verified_by=excluded.verified_by,verified_at=excluded.verified_at`,
          uuid(),
          id,
          body.userId,
          date,
          actor.id,
          new Date().toISOString(),
        ).run(),
      );
    } else {
      await measure(c, 'db', () =>
        sql('DELETE FROM attendance WHERE vihar_id = ? AND user_id = ? AND date = ?', id, body.userId, date).run(),
      );
    }
    return snapshotResponse(c, actor, { id });
  },
);

export default participationRoutes;
