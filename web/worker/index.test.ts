import { afterEach, describe, expect, it, vi } from 'vitest';
import app from './index';
import type { AssetsBinding, Env } from './index';

const assets = (): AssetsBinding => ({ fetch: vi.fn(async () => new Response('<html>app</html>')) });

const env = (): Env => ({
  ASSETS: assets(),
  API_ORIGIN: 'https://api.example.test',
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin worker', () => {
  it('proxies /api requests to the existing API with method, body and bearer token', async () => {
    const upstream = vi.fn(async (_request: Request) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', upstream);

    const response = await app.request(
      'https://admin.example.test/api/vihars/delete?source=web',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer session-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ viharId: 'vihar-1' }),
      },
      env(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(upstream).toHaveBeenCalledTimes(1);

    const forwarded = upstream.mock.calls[0]?.[0];
    expect(forwarded.url).toBe('https://api.example.test/vihars/delete?source=web');
    expect(forwarded.method).toBe('POST');
    expect(forwarded.headers.get('authorization')).toBe('Bearer session-token');
    expect(await forwarded.text()).toBe('{"viharId":"vihar-1"}');
  });

  it('marks proxied responses as no-store', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })),
    );

    const response = await app.request('https://admin.example.test/api/state', {}, env());
    expect(response.headers.get('cache-control')).toBe('no-store');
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

  it('serves the built app for every non-API route', async () => {
    const binding = assets();
    const response = await app.request(
      'https://admin.example.test/some/deep/link',
      {},
      { ASSETS: binding, API_ORIGIN: 'https://api.example.test' },
    );

    expect(await response.text()).toBe('<html>app</html>');
    expect(binding.fetch).toHaveBeenCalledTimes(1);
  });
});
