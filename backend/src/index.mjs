import { authenticate, createAuth, updateProfile } from './auth.mjs';
import { handleMaps } from './maps.mjs';
import { check, day, field, viharData } from './rules.mjs';

const json = (data, status=200, headers={}) => Response.json(data, {
  status, headers: { 'Cache-Control':'private, no-store', ...headers }
});
const uuid = () => crypto.randomUUID();
const admin = role => ['super_admin','state_admin'].includes(role);
const roles = { super_admin:'Super Admin', state_admin:'State Admin', city_coordinator:'City Coordinator',
  sangh_coordinator:'Sangh Coordinator', vihar_sevak:'Vihar Sevak', general_user:'General User' };

async function snapshot(db, sql, actor) {
  const today = day();
  const privileged = admin(actor.role);
  const batch = await db.batch([
    sql(`SELECT u.id,name,city,role,status,
      (SELECT reference FROM account_refs WHERE user_id=u.id AND user_id=?) accountRef,
      CASE WHEN u.id=? OR ? THEN mobile END mobile,
      CASE WHEN u.id=? OR ? THEN state END state,
      CASE WHEN u.id=? OR ? THEN u.created_at END joinedAt,
      CASE WHEN u.id=? OR ? THEN p.last_sign_in END lastSignIn
      FROM users u LEFT JOIN account_passwords p ON p.user_id=u.id WHERE status='approved'`,
      actor.id,...Array(4).fill([actor.id, Number(privileged)]).flat()),
    sql(`SELECT id,title,(SELECT count(*) FROM registrations WHERE vihar_id=vihars.id) participants,sangh_id sanghId,start_city startCity,destination,start_date startDate,end_date endDate,
      approval_status approvalStatus,distance_km distanceKm,schedule,route_note routeNote,sadhu_name sadhuName,sadhu_count sadhuCount,sadhvi_name sadhviName,sadhvi_count sadhviCount,start_slot startSlot,created_by createdBy,
      (SELECT uploaded_at FROM vihar_photos WHERE vihar_id=vihars.id) photoVersion
      FROM vihars WHERE approval_status='approved' AND status!='cancelled' ORDER BY start_date DESC`),
    sql(`SELECT r.vihar_id viharId,r.day_number day,r.from_city "from",r.to_city "to",r.distance_km km,r.pins
      FROM routes r JOIN vihars v ON v.id=r.vihar_id WHERE v.approval_status='approved' ORDER BY r.vihar_id,r.day_number`),
    sql('SELECT id,vihar_id viharId,user_id userId,created_at createdAt FROM registrations WHERE user_id=? OR ?',actor.id,Number(privileged)),
    sql('SELECT id,vihar_id viharId,user_id userId,date,verified,punctual FROM attendance WHERE user_id=? OR ? ORDER BY date DESC',actor.id,Number(privileged)),
    sql('SELECT id,title,body,created_at createdAt,created_by createdBy,audience FROM notifications WHERE is_public=1 ORDER BY created_at DESC'),
    sql("SELECT id,name,city,state,coordinator,status FROM sanghs WHERE status='approved'"),
    sql('SELECT id,name,order_name "order",city,note,status FROM saints WHERE status=\'approved\''),
    sql(`SELECT user_id userId, count(DISTINCT date) annual,
      count(DISTINCT CASE WHEN date>=? THEN date END) monthly
      FROM attendance WHERE verified=1 AND date>=? AND date<=? GROUP BY user_id`,today.slice(0,7)+'-01',today.slice(0,4)+'-01-01',today),
  ]);
  const [users,vihars,routes,registrations,attendance,announcements,sanghs,saints,rankings] = batch.map(x => x.results);
  for (const u of users) u.role = roles[u.role];
  for (const a of attendance) { a.punctual = Boolean(a.punctual); a.verified = Boolean(a.verified); }
  const byId = new Map();
  for (const v of vihars) {
    v.status = v.endDate < today ? 'completed' : v.startDate <= today ? 'active' : 'planned';
    v.routeSegments = [];
    byId.set(v.id,v);
  }
  for (const { viharId, pins, ...segment } of routes) {
    if (pins) segment.pins = JSON.parse(pins);
    byId.get(viharId)?.routeSegments.push(segment);
  }
  return { currentUserId:actor.id, state:{users,vihars,registrations,attendance,announcements,sanghs,saints,rankings} };
}

async function handle(request, envOrDb, maybeSecret) {
  const env = maybeSecret !== undefined
    ? { DB: envOrDb, BETTER_AUTH_SECRET: maybeSecret }
    : (envOrDb && typeof envOrDb === 'object' && 'DB' in envOrDb ? envOrDb : { DB: envOrDb, BETTER_AUTH_SECRET: maybeSecret });
  const db = env.DB;
  const secret = env.BETTER_AUTH_SECRET;
  const sql = (query,...args) => args.length ? db.prepare(query).bind(...args) : db.prepare(query);
  const path = new URL(request.url).pathname;
  if (path === '/health' && request.method === 'GET') {
    check(await sql('SELECT version FROM app_revision WHERE id=1').first(),'Database unavailable.',503);
    return json({ service:'Vihar Hub', database:'D1', ok:true });
  }
  const photo = path === '/photo';
  const read = path === '/state' || photo;
  const mapRead = path === '/maps/search' || path === '/maps/reverse';
  const mapWrite = path === '/maps/resolve-url' || path === '/maps/route';
  const isMap = mapRead || mapWrite;
  check(['/login','/signup','/state','/logout','/profile','/vihars','/vihars/edit','/vihars/delete','/vihars/photo','/vihars/photo/remove','/photo','/register','/register/withdraw','/register/remove','/attendance','/attendance/admin','/saints','/maps/search','/maps/reverse','/maps/resolve-url','/maps/route'].includes(path), 'Not found.',404);
  check(request.method === (read || mapRead ? 'GET' : 'POST'),'Method not allowed.',405);
  const raw = await request.text();
  // A group photo arrives as a base64 data URL, so that one route gets more room.
  check(raw.length <= (path === '/vihars/photo' ? 1500000 : 64000),'Request too large.',413);
  let body;
  try { body = JSON.parse(raw || '{}'); } catch { check(false,'Invalid request.'); }
  check(body && typeof body === 'object','Invalid request.');
  const identity = createAuth(db, secret);
  const signingIn = path === '/login' || path === '/signup';
  const auth = signingIn ? await authenticate(identity,db,sql,body,path === '/signup',request.headers.get('CF-Connecting-IP') || 'local') : null;
  const headers = new Headers({ authorization: request.headers.get('Authorization') || '' });
  const session = signingIn ? null : await identity.api.getSession({ headers });
  const userId = auth?.id || session?.user.id;
  check(userId,'Please sign in again.',401);
  const actor = await sql(`SELECT u.id,u.role,r.version FROM users u
    CROSS JOIN app_revision r WHERE u.id=? AND u.status='approved'`, userId).first();
  check(actor,'Please sign in again.',401);
  if (isMap) return await handleMaps({ request, path, body, db, sql, env, actor, json });
  const tag = '"' + actor.id + '-' + actor.version + '-' + day() + '"';
  if (read && request.headers.get('If-None-Match') === tag) return new Response(null,{status:304,headers:{ETag:tag}});
  if (photo) {
    // Group photos are readable by any signed-in member; they are never public.
    const photoId = fieldId(new URL(request.url).searchParams.get('viharId') || '');
    const row = await sql('SELECT mime,bytes,uploaded_at FROM vihar_photos WHERE vihar_id=?',photoId).first();
    check(row,'No photo for this Vihar.',404);
    const payload = row.bytes instanceof Uint8Array
      ? row.bytes
      : ArrayBuffer.isView(row.bytes)
        ? new Uint8Array(row.bytes.buffer, row.bytes.byteOffset, row.bytes.byteLength)
        : row.bytes instanceof ArrayBuffer
          ? new Uint8Array(row.bytes)
          : Array.isArray(row.bytes)
            ? Uint8Array.from(row.bytes)
            : null;
    check(payload && payload.byteLength > 0, 'No photo for this Vihar.', 404);
    return new Response(payload, { headers: {
      'Content-Type': row.mime,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, max-age=604800, immutable',
      ETag: '"' + row.uploaded_at + '"',
    }});
  }
  if (path === '/logout') {
    await identity.api.signOut({ headers });
    return json({});
  }
  let id;
  if (path === '/profile') {
    await updateProfile(db, sql, actor.id, session?.session?.id, body, request.headers.get('CF-Connecting-IP') || 'local');
    id = actor.id;
  }
  if (path === '/vihars/photo' || path === '/vihars/photo/remove') {
    check(admin(actor.role),'Only admins can change the group photo.',403);
    id = fieldId(body.viharId);
    check(await sql("SELECT id FROM vihars WHERE id=? AND approval_status='approved'",id).first(),'Vihar not found.',404);
    if (path === '/vihars/photo/remove') {
      await sql('DELETE FROM vihar_photos WHERE vihar_id=?',id).run();
      return json({ ...await snapshot(db,sql,actor), id });
    }
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
    check(match,'Choose a JPEG, PNG or WebP photo.');
    const mime = match[1] === 'jpg' ? 'image/jpeg' : 'image/' + match[1];
    let bytes;
    try { bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0)); }
    catch { check(false,'Choose a valid photo.'); }
    check(bytes.length > 1024,'Choose a valid photo.');
    // Keep each row under D1's value ceiling; the app downscales before upload.
    check(bytes.length <= 850000,'That photo is too large. Try a smaller one.',413);
    await sql(`INSERT INTO vihar_photos(vihar_id,mime,bytes,uploaded_by,uploaded_at) VALUES(?,?,?,?,?)
      ON CONFLICT(vihar_id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,
      uploaded_by=excluded.uploaded_by,uploaded_at=excluded.uploaded_at`,
      id,mime,bytes,actor.id,new Date().toISOString()).run();
  }
  if (path === '/vihars' || path === '/vihars/edit') {
    check(admin(actor.role),'Only admins can publish Vihars.',403);
    const v = viharData(body,(await sql("SELECT id,status FROM sanghs WHERE status='approved'").all()).results, path === '/vihars/edit');
    const editing = path === '/vihars/edit';
    id = editing ? fieldId(body.viharId) : uuid();
    if (editing) check(await sql("SELECT id FROM vihars WHERE id=? AND approval_status='approved' AND status!='cancelled'",id).first(),'Vihar not found.',404);
    const writes = editing ? [
      sql('UPDATE vihars SET sangh_id=?,title=?,start_city=?,destination=?,start_date=?,end_date=?,distance_km=?,schedule=?,route_note=?,sadhu_name=?,sadhu_count=?,sadhvi_name=?,sadhvi_count=?,start_slot=? WHERE id=?',
        v.sanghId,v.title,v.startCity,v.destination,v.startDate,v.endDate,v.distanceKm,v.schedule,v.routeNote,v.sadhuName,v.sadhuCount,v.sadhviName,v.sadhviCount,v.startSlot,id),
      sql('DELETE FROM routes WHERE vihar_id=?',id)
    ] : [
      sql(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,approval_status,distance_km,schedule,route_note,sadhu_name,sadhu_count,sadhvi_name,sadhvi_count,start_slot,created_by)
        VALUES(?,?,?,?,?,?,?,'approved',?,?,?,?,?,?,?,?,?)`,id,v.sanghId,v.title,v.startCity,v.destination,v.startDate,v.endDate,v.distanceKm,v.schedule,v.routeNote,v.sadhuName,v.sadhuCount,v.sadhviName,v.sadhviCount,v.startSlot,actor.id),
      sql('INSERT INTO registrations(id,vihar_id,user_id) VALUES(?,?,?)',uuid(),id,actor.id)
    ];
    await db.batch([...writes,
      sql(`INSERT INTO routes(vihar_id,day_number,from_city,to_city,distance_km,pins)
        SELECT ?,value->>'day',value->>'from',value->>'to',value->>'km',value->'pins' FROM json_each(?)`,id,JSON.stringify(v.routeSegments)),
    ]);
  }
  if (path === '/vihars/delete') {
    check(actor.role === 'super_admin','Only super admins can delete Vihars.',403);
    id = fieldId(body.viharId);
    const v = await sql('SELECT id FROM vihars WHERE id=?',id).first();
    check(v,'This Vihar no longer exists.',404);
    await db.batch([
      sql('DELETE FROM attendance WHERE vihar_id=?',id),
      sql('DELETE FROM registrations WHERE vihar_id=?',id),
      sql('DELETE FROM routes WHERE vihar_id=?',id),
      sql('DELETE FROM vihars WHERE id=?',id)
    ]);
  }
  if (path === '/attendance/admin') {
    check(admin(actor.role),'Only admins can mark attendance.',403);
    check(typeof body.present === 'boolean','Choose whether to mark attendance.');
    id = fieldId(body.viharId);
    check(typeof body.userId === 'string' && body.userId.length <= 100,'Choose a person.');
    const today = day();
    const v = await sql(`SELECT id FROM vihars WHERE id=? AND approval_status='approved'
      AND status!='cancelled' AND start_date<=? AND end_date>=?`,id,today,today).first();
    check(v,'Attendance can only be marked during an active Vihar.');
    const registered = await sql(`SELECT 1 FROM registrations r JOIN users u ON u.id=r.user_id
      WHERE r.vihar_id=? AND r.user_id=? AND u.status='approved'`,id,body.userId).first();
    check(registered,'Only approved registered people can be marked.');
    if (body.present) {
      await sql(`INSERT INTO attendance(id,vihar_id,user_id,date,verified,verified_by,verified_at)
        VALUES(?,?,?,?,1,?,?) ON CONFLICT(vihar_id,user_id,date)
        DO UPDATE SET verified=1,verified_by=excluded.verified_by,verified_at=excluded.verified_at`,
        uuid(),id,body.userId,today,actor.id,new Date().toISOString()).run();
    } else {
      await sql('DELETE FROM attendance WHERE vihar_id=? AND user_id=? AND date=?',id,body.userId,today).run();
    }
  }
  if (path === '/saints') {
    check(admin(actor.role),'Only admins can add saints.',403);
    const name = field(body.name,'the saint name',150);
    id = uuid();
    await sql(`INSERT INTO saints(id,name,order_name,city,note,status) VALUES(?,?,?,?,?,'approved')`,
      id,name,optionalText(body.order,'the order',100),optionalText(body.city,'the city',100),
      optionalText(body.note,'the note',1500)).run();
  }
  if (path === '/register/withdraw') {
    const viharId = trimId(body.viharId,'Choose a Vihar.');
    const v = await sql("SELECT id,created_by FROM vihars WHERE id=? AND approval_status='approved' AND status!='cancelled' AND end_date>=?",viharId,day()).first();
    check(v,'This Vihar is no longer open.');
    check(v.created_by !== actor.id,'The organiser cannot withdraw from their own Vihar.');
    check(await sql('SELECT 1 FROM registrations WHERE vihar_id=? AND user_id=?',v.id,actor.id).first(),'You are not registered for this Vihar.',404);
    check(!await sql('SELECT 1 FROM attendance WHERE vihar_id=? AND user_id=? AND verified=1',v.id,actor.id).first(),'You cannot withdraw after your attendance is verified.');
    await db.batch([
      sql('DELETE FROM attendance WHERE vihar_id=? AND user_id=?',v.id,actor.id),
      sql('DELETE FROM registrations WHERE vihar_id=? AND user_id=?',v.id,actor.id)
    ]);
    id = v.id;
  }
  if (path === '/register/remove') {
    check(admin(actor.role),'Only admins can remove participants.',403);
    const viharId = trimId(body.viharId,'Choose a Vihar.');
    const targetId = trimId(body.userId,'Choose a person.');
    const v = await sql("SELECT id,end_date,created_by FROM vihars WHERE id=? AND approval_status='approved' AND status!='cancelled'",viharId).first();
    check(v,'Vihar not found.',404);
    check(v.end_date >= day(),'This Vihar is no longer open.');
    check(v.created_by !== targetId,'The organiser cannot be removed from their own Vihar.');
    check(await sql('SELECT 1 FROM registrations WHERE vihar_id=? AND user_id=?',v.id,targetId).first(),'This member is not registered for this Vihar.',404);
    await db.batch([
      sql('DELETE FROM attendance WHERE vihar_id=? AND user_id=?',v.id,targetId),
      sql('DELETE FROM registrations WHERE vihar_id=? AND user_id=?',v.id,targetId)
    ]);
    id = v.id;
  }
  if (path === '/register' || path === '/attendance') {
    const v = await sql("SELECT id,start_date FROM vihars WHERE id=? AND approval_status='approved' AND status!='cancelled' AND end_date>=?",fieldId(body.viharId),day()).first();
    check(v,'This Vihar is no longer open.');
    if (path === '/register') {
      await sql('INSERT INTO registrations(id,vihar_id,user_id) VALUES(?,?,?)',uuid(),v.id,actor.id).run();
    } else {
      check(v.start_date <= day() && await sql('SELECT 1 FROM registrations WHERE user_id=? AND vihar_id=?',actor.id,v.id).first(),'Check in during a Vihar you have joined.');
      await sql('INSERT INTO attendance(id,vihar_id,user_id,date) VALUES(?,?,?,?)',uuid(),v.id,actor.id,day()).run();
    }
  }
  return json({ ...await snapshot(db,sql,actor), token:auth?.token,id },200,read ? { ETag:tag } : {});
}
function fieldId(value) {
  check(typeof value === 'string' && value.length <= 100,'Choose a Vihar.');
  return value;
}
function trimId(value, message) {
  check(typeof value === 'string' && value.trim() && value.length <= 100,message);
  return value.trim();
}
function optionalText(value, label, max) {
  if (value === undefined || value === null) return null;
  check(typeof value === 'string','Check ' + label + '.');
  return value.trim() ? field(value,label,max) : null;
}
export default {
  async fetch(request,env) {
    try { return await handle(request,env); }
    catch (error) {
      if (Number.isInteger(error.status)) return json({error:error.message},error.status);
      if (/UNIQUE constraint failed/.test(error.message)) {
        const path = new URL(request.url).pathname;
        return json({ error: ({ '/register':'You are already registered.', '/attendance':'Already checked in today.',
          '/signup':'That number is already in use. Sign in instead.',
          '/profile':'That mobile number is already used by another account.' })[path] || 'This Vihar already exists.' },409);
      }
      return json({error:'Could not process this request.'},500);
    }
  }
};
