import type { ZodType } from 'zod';
import {
  loginResponseSchema,
  snapshotSchema,
  type Credentials,
  type LoginResponse,
  type Snapshot,
} from './schemas';

const BASE = '/api';
const SHARE_ORIGIN = 'https://vihar-hub-api.vihar-hub.workers.dev';

export function viharShareLink(viharId: string): string {
  return `${SHARE_ORIGIN}/v/${encodeURIComponent(viharId)}`;
}

type CachedState = {
  etag: string;
  snapshot: Snapshot;
};

const stateCache = new Map<string, CachedState>();

export function clearStateCache(token?: string): void {
  if (token) stateCache.delete(token);
  else stateCache.clear();
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function messageFrom(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const value = (payload as { error?: unknown }).error;
    if (typeof value === 'string' && value.trim()) return value;
  }
  return status ? `The API answered with ${status}.` : 'The request failed.';
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => '');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

async function request(path: string, init: RequestInit & { token?: string } = {}): Promise<unknown> {
  const { token, headers, ...rest } = init;
  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(BASE + path, { ...rest, headers: requestHeaders });
  } catch {
    throw new ApiError('Cannot reach Vihar Hub. Check the API proxy and your connection.', 0);
  }

  const payload = await parseJsonSafe(response);

  if (!response.ok) {
    if (token && response.status === 401) stateCache.delete(token);
    throw new ApiError(messageFrom(payload, response.status), response.status);
  }
  return payload;
}

function parse<T>(schema: ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) throw new ApiError('The API returned an unexpected response.', 502);
  return result.data;
}

export async function login(credentials: Credentials): Promise<LoginResponse> {
  const payload = parse(loginResponseSchema, await request('/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  }));
  if (!payload.state.users.some(user => user.id === payload.currentUserId)) {
    throw new ApiError('The API did not return your account. Try again.', 502);
  }
  stateCache.delete(payload.token);
  return payload;
}

export async function fetchState(token: string): Promise<Snapshot> {
  const cached = stateCache.get(token);
  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (cached?.etag) {
    requestHeaders['If-None-Match'] = cached.etag;
  }

  let response: Response;
  try {
    response = await fetch(BASE + '/state', { method: 'GET', headers: requestHeaders });
  } catch {
    throw new ApiError('Cannot reach Vihar Hub. Check the API proxy and your connection.', 0);
  }

  if (response.status === 304) {
    if (!cached) {
      throw new ApiError('The API returned an unexpected response.', 502);
    }
    const nextEtag = response.headers.get('etag')?.trim();
    if (nextEtag) {
      stateCache.set(token, { etag: nextEtag, snapshot: cached.snapshot });
    }
    return cached.snapshot;
  }

  const payload = await parseJsonSafe(response);

  if (!response.ok) {
    if (response.status === 401) stateCache.delete(token);
    throw new ApiError(messageFrom(payload, response.status), response.status);
  }

  const snapshot = parse(snapshotSchema, payload);
  const etag = response.headers.get('etag')?.trim();
  if (etag) {
    stateCache.set(token, { etag, snapshot });
  } else {
    stateCache.delete(token);
  }
  return snapshot;
}

export async function deleteVihar(token: string, viharId: string): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/vihars/delete', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function completeVihar(
  token: string,
  viharId: string,
  completed = true,
): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/vihars/complete', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId, completed }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function withdrawRegistration(token: string, viharId: string): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/register/withdraw', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function removeParticipant(token: string, viharId: string, userId: string): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/register/remove', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId, userId }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function uploadViharPhoto(token: string, viharId: string, dataUrl: string): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/vihars/photo', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId, dataUrl }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function removeViharPhoto(token: string, viharId: string): Promise<Snapshot> {
  try {
    return parse(snapshotSchema, await request('/vihars/photo/remove', {
      method: 'POST',
      token,
      body: JSON.stringify({ viharId }),
    }));
  } finally {
    stateCache.delete(token);
  }
}

export async function fetchViharPhoto(
  token: string,
  viharId: string,
  version?: string | null,
  signal?: AbortSignal,
): Promise<Blob> {
  const params = new URLSearchParams({ viharId });
  if (version) params.set('v', version);

  let response: Response;
  try {
    response = await fetch(`${BASE}/photo?${params.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('Cannot reach Vihar Hub. Check the API proxy and your connection.', 0);
  }

  if (!response.ok) {
    if (response.status === 401) stateCache.delete(token);
    const payload = await parseJsonSafe(response);
    throw new ApiError(messageFrom(payload, response.status), response.status);
  }

  return response.blob();
}

export async function logout(token: string): Promise<void> {
  try {
    await request('/logout', { method: 'POST', token, body: '{}' });
  } finally {
    stateCache.delete(token);
  }
}

export const api = {
  login,
  fetchState,
  deleteVihar,
  completeVihar,
  viharShareLink,
  withdrawRegistration,
  removeParticipant,
  uploadViharPhoto,
  removeViharPhoto,
  fetchViharPhoto,
  logout,
  clearStateCache,
};
