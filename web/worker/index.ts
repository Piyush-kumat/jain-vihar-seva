import { Hono } from 'hono';

export type AssetsBinding = {
  fetch(request: Request): Promise<Response>;
};

export type Env = {
  ASSETS: AssetsBinding;
  API_ORIGIN?: string;
};

export const DEFAULT_API_ORIGIN = 'https://vihar-hub-api.vihar-hub.workers.dev';

const app = new Hono<{ Bindings: Env }>();

// Same-origin proxy: the browser only ever calls /api/*. The Worker forwards
// the request (method, headers, body, bearer token) to the existing Vihar Hub
// API, so the web companion never needs CORS or a second API implementation.
app.all('/api/*', async c => {
  const incoming = new URL(c.req.url);
  const origin = (c.env.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  const target = new URL(origin + incoming.pathname.slice(4) + incoming.search);

  try {
    const response = await fetch(new Request(target, c.req.raw));
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return c.json({ error: 'The Vihar Hub API is unreachable right now.' }, 502);
  }
});

// Everything else is the built SPA (index.html and hashed assets).
app.all('*', c => c.env.ASSETS.fetch(c.req.raw));

export default app;
