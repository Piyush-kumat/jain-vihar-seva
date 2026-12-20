import { afterEach, describe, expect, it, vi } from 'vitest';
import app from './index';
import type { AssetsBinding, Env } from './index';

const assets = (): AssetsBinding => ({ fetch: vi.fn(async () => new Response('<html>app</html>')) });

const env = (): Env => ({
  ASSETS: assets(),
  API_ORIGIN: 'https://api.example.test',
});

function createImmutableResponse(body: string, init?: ResponseInit): Response {
  const response = new Response(body, init);
  const immutableError = () => {
    throw new TypeError("Can't modify immutable headers.");
  };
  Object.defineProperty(response.headers, 'set', { value: immutableError });
  Object.defineProperty(response.headers, 'append', { value: immutableError });
  Object.defineProperty(response.headers, 'delete', { value: immutableError });
  return response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin worker', () => {
  it('proxies /api requests to the existing API with method, body, manual redirect and bearer token', async () => {
    const upstream = vi.fn(async (_request: Request) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', upstream);

    const response = await app.request(
      'https://admin.example.test/api/vihars/delete?source=web',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer session-token',
          'Content-Type': 'application/json',
          Connection: 'keep-alive',
        },
        body: JSON.stringify({ viharId: 'vihar-1' }),
      },
      env(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(upstream).toHaveBeenCalledTimes(1);

    const forwarded = upstream.mock.calls[0]?.[0];
    expect(forwarded).toBeInstanceOf(Request);
    expect(forwarded.url).toBe('https://api.example.test/vihars/delete?source=web');
    expect(forwarded.method).toBe('POST');
    expect(forwarded.redirect).toBe('manual');
    expect(forwarded.headers.get('authorization')).toBe('Bearer session-token');
    expect(forwarded.headers.get('connection')).toBeNull();
    expect(await forwarded.text()).toBe('{"viharId":"vihar-1"}');
  });

  it('marks non-photo proxied responses as no-store and strips set-cookie and hop-by-hop headers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{}', {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Set-Cookie': 'sid=secret; HttpOnly',
              Connection: 'x-hop-custom',
              'x-hop-custom': 'drop-me',
              'Keep-Alive': 'timeout=5',
              ETag: '"state-v1"',
            },
          }),
      ),
    );

    const response = await app.request('https://admin.example.test/api/state', {}, env());
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('connection')).toBeNull();
    expect(response.headers.get('x-hop-custom')).toBeNull();
    expect(response.headers.get('keep-alive')).toBeNull();
    expect(response.headers.get('etag')).toBe('"state-v1"');
  });

  it('preserves private Cache-Control, ETag, Content-Disposition and Vary: Authorization on GET /api/photo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
            status: 200,
            headers: {
              'Content-Type': 'image/jpeg',
              'Cache-Control': 'public, max-age=31536000, immutable',
              ETag: '"photo-v1"',
              'Content-Disposition': 'inline; filename="group.jpg"',
              Vary: 'Accept-Encoding',
            },
          }),
      ),
    );

    const response = await app.request(
      'https://admin.example.test/api/photo?viharId=v1&v=1',
      { headers: { Authorization: 'Bearer session-token' } },
      env(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(response.headers.get('etag')).toBe('"photo-v1"');
    expect(response.headers.get('content-disposition')).toBe('inline; filename="group.jpg"');
    expect(response.headers.get('vary')).toBe('Accept-Encoding, Authorization');
  });

  it('preserves private Cache-Control and Vary: Authorization on GET /api/me/photo, /api/members/:id/photo, and /api/saints/:id/photo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        if (request.headers.get('if-none-match')) {
          return new Response(null, {
            status: 304,
            headers: {
              ETag: `"etag-${url.pathname}"`,
              'Cache-Control': 'private, max-age=604800, immutable',
            },
          });
        }
        return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'public, max-age=604800, immutable',
            ETag: `"etag-${url.pathname}"`,
            Vary: 'Accept-Encoding',
          },
        });
      }),
    );

    for (const path of ['/api/me/photo', '/api/members/u1/photo', '/api/saints/s1/photo']) {
      const res = await app.request(
        `https://admin.example.test${path}?v=1`,
        { headers: { Authorization: 'Bearer session-token' } },
        env(),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, max-age=604800, immutable');
      expect(res.headers.get('vary')).toBe('Accept-Encoding, Authorization');
      expect(res.headers.get('etag')).toBe(`"etag-${path.slice(4)}"`);

      const notModified = await app.request(
        `https://admin.example.test${path}?v=1`,
        { headers: { Authorization: 'Bearer session-token', 'If-None-Match': `"etag-${path.slice(4)}"` } },
        env(),
      );
      expect(notModified.status).toBe(304);
      expect(notModified.headers.get('cache-control')).toBe('private, max-age=604800, immutable');
      expect(notModified.headers.get('vary')).toBe('Authorization');
    }

    // Non-GET or non-matching paths still stay strictly no-store.
    const postPhoto = await app.request(
      'https://admin.example.test/api/me/photo',
      { method: 'POST', headers: { Authorization: 'Bearer session-token' }, body: '{}' },
      env(),
    );
    expect(postPhoto.headers.get('cache-control')).toBe('no-store');

    const nestedPath = await app.request(
      'https://admin.example.test/api/members/u1/photo/remove',
      { headers: { Authorization: 'Bearer session-token' } },
      env(),
    );
    expect(nestedPath.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps no-store on non-ok GET /api/photo responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'No photo' }), {
            status: 404,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=600',
            },
          }),
      ),
    );

    const response = await app.request('https://admin.example.test/api/photo?viharId=v1', {}, env());
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('passes through 304 Not Modified without throwing on null-body status for /api/photo and /api/state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (request: Request) =>
          new Response(null, {
            status: 304,
            headers: request.url.includes('/photo')
              ? {
                  ETag: '"photo-v1"',
                  'Cache-Control': 'private, max-age=31536000, immutable',
                }
              : {
                  ETag: '"state-v1"',
                },
          }),
      ),
    );

    const photoRes = await app.request(
      'https://admin.example.test/api/photo?viharId=v1&v=1',
      { headers: { 'If-None-Match': '"photo-v1"' } },
      env(),
    );
    expect(photoRes.status).toBe(304);
    expect(photoRes.body).toBeNull();
    expect(photoRes.headers.get('etag')).toBe('"photo-v1"');
    expect(photoRes.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(photoRes.headers.get('vary')).toBe('Authorization');

    const stateRes = await app.request(
      'https://admin.example.test/api/state',
      { headers: { 'If-None-Match': '"state-v1"' } },
      env(),
    );
    expect(stateRes.status).toBe(304);
    expect(stateRes.body).toBeNull();
    expect(stateRes.headers.get('etag')).toBe('"state-v1"');
    expect(stateRes.headers.get('cache-control')).toBe('no-store');
  });

  it('returns a JSON 502 when the API cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );

    const response = await app.request('https://admin.example.test/api/state', {}, env());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'The Vihar Hub API is unreachable right now.' });
  });

  it('serves the built app with security headers even when ASSETS returns immutable headers', async () => {
    const binding: AssetsBinding = {
      fetch: vi.fn(async () =>
        createImmutableResponse('<html>app</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    };

    const response = await app.request(
      'https://admin.example.test/some/deep/link',
      {},
      { ASSETS: binding, API_ORIGIN: 'https://api.example.test' },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<html>app</html>');
    expect(binding.fetch).toHaveBeenCalledTimes(1);
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('strict-transport-security')).toContain('max-age=');
    expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    const csp = response.headers.get('content-security-policy');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self' blob: data:");
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
