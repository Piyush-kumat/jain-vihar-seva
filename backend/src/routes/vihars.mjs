import { Hono } from 'hono';
import { makeSql, snapshotResponse } from '../db.mjs';
import { check, field, fieldId, optionalText, viharData } from '../rules.mjs';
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
        sql('INSERT INTO registrations(id,vihar_id,user_id) VALUES(?,?,?)', uuid(), id, actor.id),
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

    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
      String(body.dataUrl || ''),
    );
    check(match, 'Choose a JPEG, PNG or WebP photo.');
    const mime = match[1] === 'jpg' ? 'image/jpeg' : 'image/' + match[1];
    let bytes;
    try {
      bytes = Uint8Array.from(atob(match[2]), ch => ch.charCodeAt(0));
    } catch {
      check(false, 'Choose a valid photo.');
    }
    check(bytes.length > 1024, 'Choose a valid photo.');
    // Keep each row under D1's value ceiling; the app downscales before upload.
    check(bytes.length <= 850000, 'That photo is too large. Try a smaller one.', 413);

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
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const db = c.env.DB;
    const sql = makeSql(db);

    const name = field(body.name, 'the saint name', 150);
    const order = optionalText(body.order, 'the order', 100);
    const city = optionalText(body.city, 'the city', 100);
    const note = optionalText(body.note, 'the note', 1500);
    const id = uuid();

    await measure(c, 'db', () =>
      sql(
        "INSERT INTO saints(id,name,order_name,city,note,status) VALUES(?,?,?,?,?,'approved')",
        id,
        name,
        order,
        city,
        note,
      ).run(),
    );

    return snapshotResponse(c, actor, { id });
  },
);

export default viharRoutes;
