import { Hono } from 'hono';
import {
  fetchPhoto,
  makeStateTag,
  matchesIfNoneMatch,
  probePhotoMeta,
  snapshotResponse,
} from '../db.mjs';
import { check, fieldId } from '../rules.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { measure } from '../middleware/timing.mjs';

const stateRoutes = new Hono();

stateRoutes.get('/state', requireAuth, async c => {
  const actor = c.get('actor');
  const today = c.get('today');
  const tag = makeStateTag(actor.id, actor.version, today);
  if (matchesIfNoneMatch(c.req.header('If-None-Match'), tag)) {
    return c.body(null, 304, {
      ETag: tag,
      'Cache-Control': 'private, no-store',
    });
  }
  return snapshotResponse(c, actor);
});

stateRoutes.get('/photo', requireAuth, async c => {
  // Group photos are readable by any signed-in member; they are never public.
  // ETag and conditional checks are completely independent of /state's ETag.
  const photoId = fieldId(c.req.query('viharId') || '');
  const cacheControl = c.req.query('v')
    ? 'private, max-age=604800, immutable'
    : 'private, no-cache';

  const ifNoneMatch = c.req.header('If-None-Match');
  if (ifNoneMatch) {
    const meta = await measure(c, 'db', () => probePhotoMeta(c.env.DB, photoId));
    check(meta, 'No photo for this Vihar.', 404);
    const metaEtag = `"${meta.uploaded_at}"`;
    if (matchesIfNoneMatch(ifNoneMatch, metaEtag)) {
      return c.body(null, 304, {
        ETag: metaEtag,
        'Cache-Control': cacheControl,
      });
    }
  }

  const row = await measure(c, 'db', () => fetchPhoto(c.env.DB, photoId));
  check(row, 'No photo for this Vihar.', 404);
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

  return c.body(payload, 200, {
    'Content-Type': row.mime,
    'Content-Disposition': 'inline',
    'Cache-Control': cacheControl,
    ETag: `"${row.uploaded_at}"`,
  });
});

export default stateRoutes;
