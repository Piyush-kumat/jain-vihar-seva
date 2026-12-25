import { Hono } from 'hono';
import {
  fetchPublicViharSummary,
  fetchSaintPhoto,
  fetchUserPhoto,
  makeSql,
  matchesIfNoneMatch,
  probeSaintPhotoMeta,
  probeUserPhotoMeta,
  snapshotResponse,
} from '../db.mjs';
import { check, trimId } from '../rules.mjs';
import {
  ASSET_LINKS,
  parseImageDataUrl,
  renderNotFoundViharHtml,
  renderPublicViharHtml,
} from '../community-shared.mjs';
import { requireAdmin, requireAuth, requireSuperAdmin } from '../middleware/auth.mjs';
import { jsonBody } from '../middleware/body.mjs';
import { measure } from '../middleware/timing.mjs';

export { parseImageDataUrl };

const communityRoutes = new Hono();

communityRoutes.post(
  '/members/promote',
  requireAuth,
  requireSuperAdmin('Only super admins can add admins.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const id = trimId(c.get('body').userId, 'Choose an eligible member.');
    const sql = makeSql(c.env.DB);
    const eligible = `id = ? AND status = 'approved' AND role NOT IN ('super_admin', 'state_admin')`;
    const [, updated] = await measure(c, 'db', () => c.env.DB.batch([
      sql(`INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, details)
           SELECT ?, 'grant_state_admin', 'user', id, role FROM users WHERE ${eligible}`, actor.id, id),
      sql(`UPDATE users SET role = 'state_admin', updated_at = ? WHERE ${eligible} RETURNING id`,
        new Date().toISOString(), id),
    ]));
    check(updated.results.length, 'Choose an eligible member.', 409);
    return snapshotResponse(c, actor, { id });
  },
);

function normalizeBlob(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (ArrayBuffer.isView(bytes)) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  if (Array.isArray(bytes)) return Uint8Array.from(bytes);
  return null;
}

async function servePhoto(c, { probeMeta, fetchRow, id, notFoundMessage }) {
  const cacheControl = c.req.query('v')
    ? 'private, max-age=604800, immutable'
    : 'private, no-cache';

  const ifNoneMatch = c.req.header('If-None-Match');
  if (ifNoneMatch) {
    const meta = await measure(c, 'db', () => probeMeta(c.env.DB, id));
    check(meta, notFoundMessage, 404);
    const metaEtag = `"${meta.uploaded_at}"`;
    if (matchesIfNoneMatch(ifNoneMatch, metaEtag)) {
      return c.body(null, 304, {
        ETag: metaEtag,
        'Cache-Control': cacheControl,
      });
    }
  }

  const row = await measure(c, 'db', () => fetchRow(c.env.DB, id));
  check(row, notFoundMessage, 404);
  const payload = normalizeBlob(row.bytes);
  check(payload && payload.byteLength > 0, notFoundMessage, 404);

  return c.body(payload, 200, {
    'Content-Type': row.mime,
    'Content-Disposition': 'inline',
    'Cache-Control': cacheControl,
    ETag: `"${row.uploaded_at}"`,
  });
}

async function handleMyPhotoUpload(c) {
  const actor = c.get('actor');
  const body = c.get('body');
  const { mime, bytes } = parseImageDataUrl(body.dataUrl, 512_000, 256);
  const sql = makeSql(c.env.DB);

  await measure(c, 'db', () =>
    sql(
      `INSERT INTO user_photos(user_id,mime,bytes,uploaded_at) VALUES(?,?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,
       uploaded_at=excluded.uploaded_at`,
      actor.id,
      mime,
      bytes,
      new Date().toISOString(),
    ).run(),
  );

  return snapshotResponse(c, actor);
}

async function handleMyPhotoRemove(c) {
  const actor = c.get('actor');
  const sql = makeSql(c.env.DB);
  await measure(c, 'db', () => sql('DELETE FROM user_photos WHERE user_id = ?', actor.id).run());
  return snapshotResponse(c, actor);
}

communityRoutes.post('/me/photo', requireAuth, jsonBody(1_000_000), handleMyPhotoUpload);
communityRoutes.put('/me/photo', requireAuth, jsonBody(1_000_000), handleMyPhotoUpload);
communityRoutes.post('/me/photo/remove', requireAuth, jsonBody(), handleMyPhotoRemove);
communityRoutes.delete('/me/photo', requireAuth, handleMyPhotoRemove);

communityRoutes.get('/me/photo', requireAuth, async c => {
  const actor = c.get('actor');
  return servePhoto(c, {
    probeMeta: probeUserPhotoMeta,
    fetchRow: fetchUserPhoto,
    id: actor.id,
    notFoundMessage: 'No profile photo.',
  });
});

communityRoutes.get('/members/:id/photo', requireAuth, async c => {
  const memberId = trimId(c.req.param('id'), 'Choose a member.');
  return servePhoto(c, {
    probeMeta: probeUserPhotoMeta,
    fetchRow: fetchUserPhoto,
    id: memberId,
    notFoundMessage: 'No profile photo.',
  });
});

communityRoutes.post(
  '/saints/photo',
  requireAuth,
  requireAdmin('Only admins can update saint photos.'),
  jsonBody(1_500_000),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const sql = makeSql(c.env.DB);

    const saintId = trimId(body.saintId, 'Choose a saint.');
    const existing = await measure(c, 'db', () =>
      sql("SELECT id FROM saints WHERE id = ? AND status = 'approved'", saintId).first(),
    );
    check(existing, 'Saint not found.', 404);

    const { mime, bytes } = parseImageDataUrl(body.dataUrl, 850_000, 256);

    await measure(c, 'db', () =>
      sql(
        `INSERT INTO saint_photos(saint_id,mime,bytes,uploaded_by,uploaded_at) VALUES(?,?,?,?,?)
         ON CONFLICT(saint_id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,
         uploaded_by=excluded.uploaded_by,uploaded_at=excluded.uploaded_at`,
        saintId,
        mime,
        bytes,
        actor.id,
        new Date().toISOString(),
      ).run(),
    );

    return snapshotResponse(c, actor, { id: saintId });
  },
);

communityRoutes.post(
  '/saints/photo/remove',
  requireAuth,
  requireAdmin('Only admins can update saint photos.'),
  jsonBody(),
  async c => {
    const actor = c.get('actor');
    const body = c.get('body');
    const sql = makeSql(c.env.DB);

    const saintId = trimId(body.saintId, 'Choose a saint.');
    const existing = await measure(c, 'db', () =>
      sql("SELECT id FROM saints WHERE id = ? AND status = 'approved'", saintId).first(),
    );
    check(existing, 'Saint not found.', 404);

    await measure(c, 'db', () => sql('DELETE FROM saint_photos WHERE saint_id = ?', saintId).run());
    return snapshotResponse(c, actor, { id: saintId });
  },
);

communityRoutes.get('/saints/:id/photo', requireAuth, async c => {
  const saintId = trimId(c.req.param('id'), 'Choose a saint.');
  return servePhoto(c, {
    probeMeta: probeSaintPhotoMeta,
    fetchRow: fetchSaintPhoto,
    id: saintId,
    notFoundMessage: 'No photo for this saint.',
  });
});

communityRoutes.get('/.well-known/assetlinks.json', c =>
  c.json(ASSET_LINKS, 200, {
    'Cache-Control': 'public, max-age=3600',
  }),
);

communityRoutes.get('/v/:id', async c => {
  const rawId = c.req.param('id');
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  if (!id || id.length > 100) {
    return c.html(renderNotFoundViharHtml(), 404, {
      'Cache-Control': 'private, no-store',
    });
  }
  const today = c.get('today');
  const summary = await measure(c, 'db', () =>
    fetchPublicViharSummary(c.env.DB, id, today),
  );
  if (!summary) {
    return c.html(renderNotFoundViharHtml(), 404, {
      'Cache-Control': 'private, no-store',
    });
  }
  const origin = new URL(c.req.url).origin;
  return c.html(renderPublicViharHtml(summary, origin), 200, {
    'Cache-Control': 'public, max-age=300',
  });
});

export default communityRoutes;
