import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';

export type AssetsBinding = {
  fetch(request: Request): Promise<Response>;
};

export type Env = {
  ASSETS: AssetsBinding;
  API_ORIGIN?: string;
};

export const DEFAULT_API_ORIGIN = 'https://vihar-hub-api.vihar-hub.workers.dev';

const PHOTO_READ_PATH_RE = /^\/(?:photo|me\/photo|(?:members|saints)\/[^/]+\/photo)$/;

function isPhotoReadPath(path: string): boolean {
  return PHOTO_READ_PATH_RE.test(path);
}

const NULL_BODY_STATUSES = new Set([204, 205, 304]);

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

function stripHopByHopHeaders(headers: Headers): void {
  const connection = headers.get('connection');
  if (connection) {
    for (const token of connection.split(',')) {
      const name = token.trim().toLowerCase();
      if (name) headers.delete(name);
    }
  }
  for (const name of HOP_BY_HOP_HEADERS) {
    headers.delete(name);
  }
}

function ensurePrivateCacheControl(raw: string | null): string {
  if (!raw || !raw.trim()) return 'private, no-cache';
  const directives = raw
    .split(',')
    .map(part => part.trim())
    .filter(part => part.length > 0 && !/^public$/i.test(part));
  if (!directives.some(part => /^private$/i.test(part))) {
    directives.unshift('private');
  }
  return directives.join(', ');
}

function appendVary(headers: Headers, value: string): void {
  const existing = headers.get('vary');
  if (!existing) {
    headers.set('Vary', value);
    return;
  }
  const tokens = existing
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
  if (tokens.some(token => token === '*' || token.toLowerCase() === value.toLowerCase())) {
    return;
  }
  headers.set('Vary', [...tokens, value].join(', '));
}

function cloneMutableResponse(response: Response, headers?: Headers): Response {
  const body = NULL_BODY_STATUSES.has(response.status) ? null : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers ?? new Headers(response.headers),
  });
}

const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  secureHeaders({
    xFrameOptions: 'DENY',
    xContentTypeOptions: 'nosniff',
    referrerPolicy: 'no-referrer',
    strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
    crossOriginOpenerPolicy: 'same-origin',
    crossOriginResourcePolicy: 'same-origin',
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'blob:', 'data:'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
    },
  }),
);

app.use('*', async (c, next) => {
  await next();
  c.header('X-Robots-Tag', 'noindex, nofollow');
});

// Same-origin proxy: the browser only ever calls /api/*. The Worker forwards
// the request (method, headers, body, bearer token) to the existing Vihar Hub
// API, so the web companion never needs CORS or a second API implementation.
app.all('/api/*', async c => {
  const incoming = new URL(c.req.url);
  const upstreamPath = incoming.pathname.slice(4);
  const origin = (c.env.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  const target = new URL(origin + upstreamPath + incoming.search);

  const method = c.req.raw.method.toUpperCase();
  const requestHeaders = new Headers(c.req.raw.headers);
  stripHopByHopHeaders(requestHeaders);
  requestHeaders.delete('host');

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const requestInit: RequestInit & { duplex?: 'half' } = {
    method,
    headers: requestHeaders,
    redirect: 'manual',
  };
  if (hasBody && c.req.raw.body !== null) {
    requestInit.body = c.req.raw.body;
    requestInit.duplex = 'half';
  }

  const forwardedRequest = new Request(target, requestInit);

  try {
    const response = await fetch(forwardedRequest);
    const headers = new Headers(response.headers);
    stripHopByHopHeaders(headers);
    headers.delete('set-cookie');

    const isPhotoRead = method === 'GET' && isPhotoReadPath(upstreamPath);
    if (isPhotoRead && (response.ok || response.status === 304)) {
      headers.set('Cache-Control', ensurePrivateCacheControl(headers.get('cache-control')));
      appendVary(headers, 'Authorization');
    } else {
      headers.set('Cache-Control', 'no-store');
    }

    return cloneMutableResponse(response, headers);
  } catch {
    return c.json({ error: 'The Vihar Hub API is unreachable right now.' }, 502);
  }
});

// Everything else is the built SPA (index.html and hashed assets).
// Clone into a mutable Response so security-header middleware never throws on
// Cloudflare Workers' immutable asset responses.
app.all('*', async c => {
  const asset = await c.env.ASSETS.fetch(c.req.raw);
  return cloneMutableResponse(asset);
});

export default app;
