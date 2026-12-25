import { matchesStartCity } from '../../../src/data/cities.mjs';
import { Hono } from 'hono';
import { makeSql, snapshotResponse } from '../db.mjs';
import { check, fieldId, trimId, viharData } from '../rules.mjs';
import { parseImageDataUrl, saintProfileFields } from '../community-shared.mjs';
import { requireAdmin, requireAuth, requireSuperAdmin } from '../middleware/auth.mjs';
import { jsonBody } from '../middleware/body.mjs';
import { measure } from '../middleware/timing.mjs';

const uuid = () => crypto.randomUUID();
const viharRoutes = new Hono();

viharRoutes.post(
  '/vihars',
  requireAuth,
  requireAdmin('Only admins can publish Vihars.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const today = c.get('today');
    const db = c.env.DB;
    const sql = makeSql(db);

    const sanghs = await measure(c, 'db', async () =>
      (await sql("SELECT id, status FROM sanghs WHERE status = 'approved'").all()).results,
    );
    const v = viharData(body, sanghs, false, today);
    const id = uuid();

    await measure(c, 'db', () =>
      db.batch([
        sql(
          `INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,approval_status,distance_km,schedule,route_note,sadhu_name,sadhu_count,sadhvi_name,sadhvi_count,start_slot,created_by)
           VALUES(?,?,?,?,?,?,?,'approved',?,?,?,?,?,?,?,?,?)`,
          id,
          v.sanghId,
          v.title,
          v.startCity,
          v.destination,
          v.startDate,
          v.endDate,
          v.distanceKm,
          v.schedule,
          v.routeNote,
          v.sadhuName,
          v.sadhuCount,
          v.sadhviName,
          v.sadhviCount,
          v.startSlot,
          actor.id,
        ),
        ...(matchesStartCity(actor.city, v.startCity) ? [
          sql('INSERT INTO registrations(id,vihar_id,user_id) SELECT ?,?,id FROM users WHERE id=? AND city=?',
            uuid(), id, actor.id, actor.city),
        ] : []),
        sql(
          `INSERT INTO routes(vihar_id,day_number,from_city,to_city,distance_km,pins)
           SELECT ?,value->>'day',value->>'from',value->>'to',value->>'km',value->'pins' FROM json_each(?)`,
          id,
          JSON.stringify(v.routeSegments),
        ),
      ]),
    );

    return snapshotResponse(c, actor, { id });
  },
);

viharRoutes.post(
  '/vihars/edit',
  requireAuth,
  requireAdmin('Only admins can publish Vihars.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const today = c.get('today');
    const db = c.env.DB;
    const sql = makeSql(db);

    const lookupId = typeof body.viharId === 'string' ? body.viharId : '';
    const [sanghsRes, existingRes] = await measure(c, 'db', () =>
      db.batch([
        sql("SELECT id, status FROM sanghs WHERE status = 'approved'"),
        sql(
          "SELECT id FROM vihars WHERE id = ? AND approval_status = 'approved' AND status != 'cancelled'",
          lookupId,
        ),
      ]),
    );
    const v = viharData(body, sanghsRes.results, true, today);
    const id = fieldId(body.viharId);
    check(existingRes.results[0], 'Vihar not found.', 404);

    await measure(c, 'db', () =>
      db.batch([
        sql(
          `UPDATE vihars
           SET sangh_id=?,title=?,start_city=?,destination=?,start_date=?,end_date=?,distance_km=?,schedule=?,route_note=?,sadhu_name=?,sadhu_count=?,sadhvi_name=?,sadhvi_count=?,start_slot=?
           WHERE id=?`,
          v.sanghId,
          v.title,
          v.startCity,
          v.destination,
          v.startDate,
          v.endDate,
          v.distanceKm,
          v.schedule,
          v.routeNote,
          v.sadhuName,
          v.sadhuCount,
          v.sadhviName,
          v.sadhviCount,
          v.startSlot,
          id,
        ),
        sql('DELETE FROM routes WHERE vihar_id = ?', id),
        sql(
          `INSERT INTO routes(vihar_id,day_number,from_city,to_city,distance_km,pins)
           SELECT ?,value->>'day',value->>'from',value->>'to',value->>'km',value->'pins' FROM json_each(?)`,
          id,
          JSON.stringify(v.routeSegments),
        ),
      ]),
    );

    return snapshotResponse(c, actor, { id });
  },
);

viharRoutes.post(
  '/vihars/delete',
  requireAuth,
  requireSuperAdmin('Only super admins can delete Vihars.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const db = c.env.DB;
    const sql = makeSql(db);

    const id = fieldId(body.viharId);
    const existing = await measure(c, 'db', () =>
      sql('SELECT id FROM vihars WHERE id = ?', id).first(),
    );
    check(existing, 'This Vihar no longer exists.', 404);

    await measure(c, 'db', () =>
      db.batch([
        sql('DELETE FROM attendance WHERE vihar_id = ?', id),
        sql('DELETE FROM registrations WHERE vihar_id = ?', id),
        sql('DELETE FROM routes WHERE vihar_id = ?', id),
        sql('DELETE FROM vihars WHERE id = ?', id),
      ]),
    );

    return snapshotResponse(c, actor, { id });
  },
);

async function handleViharComplete(c) {
  const actor = c.get('actor');
  const body = c.get('body');
  const today = c.get('today');
  const db = c.env.DB;
  const sql = makeSql(db);

  const paramId = c.req.param('id');
  const id = trimId(paramId !== undefined ? paramId : body.viharId, 'Choose a Vihar.');
  const completed = body.completed === undefined ? true : body.completed;
  check(typeof completed === 'boolean', 'Choose whether to mark this Vihar completed.');

  const existing = await measure(c, 'db', () =>
    sql(
      "SELECT id, start_date, end_date, status, completed_at FROM vihars WHERE id = ? AND approval_status = 'approved' AND status != 'cancelled'",
      id,
    ).first(),
  );
  check(existing, 'Vihar not found.', 404);

  const nowIso = new Date().toISOString();
  if (completed !== false) {
    await measure(c, 'db', () =>
      sql(
        "UPDATE vihars SET status = 'completed', completed_at = ?, completed_by = ?, updated_at = ? WHERE id = ?",
        nowIso,
        actor.id,
        nowIso,
        id,
      ).run(),
    );
  } else {
    check(existing.end_date >= today, 'Cannot reopen a Vihar whose end date has passed.');
    await measure(c, 'db', () =>
      sql(
        "UPDATE vihars SET status = 'active', completed_at = NULL, completed_by = NULL, updated_at = ? WHERE id = ?",
        nowIso,
        id,
      ).run(),
    );
  }

  return snapshotResponse(c, actor, { id });
}

viharRoutes.post(
  '/vihars/complete',
  requireAuth,
  requireAdmin('Only admins can mark a Vihar completed.'),
  jsonBody(),
  handleViharComplete,
);

viharRoutes.post(
  '/vihars/:id/complete',
  requireAuth,
  requireAdmin('Only admins can mark a Vihar completed.'),
  jsonBody(),
  handleViharComplete,
);

viharRoutes.post(
  '/vihars/photo',
  requireAuth,
  requireAdmin('Only admins can change the group photo.'),
  jsonBody(1_500_000),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const db = c.env.DB;
    const sql = makeSql(db);

    const id = fieldId(body.viharId);
    const existing = await measure(c, 'db', () =>
      sql("SELECT id FROM vihars WHERE id = ? AND approval_status = 'approved'", id).first(),
    );
    check(existing, 'Vihar not found.', 404);

    // Keep each row under D1's value ceiling; the app downscales before upload.
    const { mime, bytes } = parseImageDataUrl(body.dataUrl, 850_000, 1025);

    await measure(c, 'db', () =>
      sql(
        `INSERT INTO vihar_photos(vihar_id,mime,bytes,uploaded_by,uploaded_at) VALUES(?,?,?,?,?)
         ON CONFLICT(vihar_id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,
         uploaded_by=excluded.uploaded_by,uploaded_at=excluded.uploaded_at`,
        id,
        mime,
        bytes,
        actor.id,
        new Date().toISOString(),
      ).run(),
    );

    return snapshotResponse(c, actor, { id });
  },
);

viharRoutes.post(
  '/vihars/photo/remove',
  requireAuth,
  requireAdmin('Only admins can change the group photo.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const db = c.env.DB;
    const sql = makeSql(db);

    const id = fieldId(body.viharId);
    const existing = await measure(c, 'db', () =>
      sql("SELECT id FROM vihars WHERE id = ? AND approval_status = 'approved'", id).first(),
    );
    check(existing, 'Vihar not found.', 404);

    await measure(c, 'db', () => sql('DELETE FROM vihar_photos WHERE vihar_id = ?', id).run());
    return snapshotResponse(c, actor, { id });
  },
);

viharRoutes.post(
  '/saints',
  requireAuth,
  requireAdmin('Only admins can add saints.'),
  jsonBody(1_500_000),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const db = c.env.DB;
    const sql = makeSql(db);

    const { name, category, order, city, note } = saintProfileFields(body);
    const hasPhoto = body.dataUrl !== undefined && body.dataUrl !== null && body.dataUrl !== '';
    const photo = hasPhoto ? parseImageDataUrl(body.dataUrl, 850_000, 256) : null;
    const id = uuid();

    if (photo) {
      const nowIso = new Date().toISOString();
      await measure(c, 'db', () =>
        db.batch([
          sql(
            "INSERT INTO saints(id,name,category,order_name,city,note,status) VALUES(?,?,?,?,?,?,'approved')",
            id,
            name,
            category,
            order,
            city,
            note,
          ),
          sql(
            'INSERT INTO saint_photos(saint_id,mime,bytes,uploaded_by,uploaded_at) VALUES(?,?,?,?,?)',
            id,
            photo.mime,
            photo.bytes,
            actor.id,
            nowIso,
          ),
        ]),
      );
    } else {
      await measure(c, 'db', () =>
        sql(
          "INSERT INTO saints(id,name,category,order_name,city,note,status) VALUES(?,?,?,?,?,?,'approved')",
          id,
          name,
          category,
          order,
          city,
          note,
        ).run(),
      );
    }

    return snapshotResponse(c, actor, { id });
  },
);

viharRoutes.post(
  '/saints/edit',
  requireAuth,
  requireAdmin('Only admins can edit saints.'),
  jsonBody(),
  async c => {
    const body = c.get('body');
    const id = trimId(body.saintId, 'Choose a saint.');
    const { name, category, order, city, note } = saintProfileFields(body);
    const sql = makeSql(c.env.DB);
    const updated = await measure(c, 'db', () =>
      sql(
        `UPDATE saints SET name=?, category=?, order_name=?, city=?, note=?
         WHERE id=? AND status='approved' RETURNING id`,
        name, category, order, city, note, id,
      ).first(),
    );
    check(updated, 'Saint not found.', 404);
    return snapshotResponse(c, c.get('actor'), { id });
  },
);

export default viharRoutes;
