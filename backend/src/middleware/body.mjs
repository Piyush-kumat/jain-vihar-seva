import { check } from '../rules.mjs';

/**
 * POST/PUT streaming UTF-8 byte-limit + JSON body parser.
 * Checks Content-Length fast-path and streams chunks so oversized bodies abort early.
 * Intentionally does NOT require Content-Type: application/json.
 */
export const jsonBody = (maxBytes = 64_000) => async (c, next) => {
  if (c.req.method !== 'POST' && c.req.method !== 'PUT') return next();

  const contentLength = c.req.header('content-length');
  if (contentLength !== undefined) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      check(false, 'Request too large.', 413);
    }
  }

  const stream = c.req.raw.body;
  let raw = '';
  if (stream) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          try { await reader.cancel(); } catch {}
          check(false, 'Request too large.', 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }

  let body;
  try {
    body = JSON.parse(raw || '{}');
  } catch {
    check(false, 'Invalid request.', 400);
  }
  check(body && typeof body === 'object' && !Array.isArray(body), 'Invalid request.', 400);
  c.set('body', body);
  return next();
};
