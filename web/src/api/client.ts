import type { ZodType } from 'zod';
import {
  loginResponseSchema,
  snapshotSchema,
  type Credentials,
  type LoginResponse,
  type Snapshot,
} from './schemas';

const BASE = '/api';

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

  const text = await response.text().catch(() => '');
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = {};
    }
  }

  if (!response.ok) throw new ApiError(messageFrom(payload, response.status), response.status);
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
  return payload;
}

export async function fetchState(token: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/state', { method: 'GET', token }));
}

export async function deleteVihar(token: string, viharId: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/vihars/delete', {
    method: 'POST',
    token,
    body: JSON.stringify({ viharId }),
  }));
}

export async function withdrawRegistration(token: string, viharId: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/register/withdraw', {
    method: 'POST',
    token,
    body: JSON.stringify({ viharId }),
  }));
}

export async function removeParticipant(token: string, viharId: string, userId: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/register/remove', {
    method: 'POST',
    token,
    body: JSON.stringify({ viharId, userId }),
  }));
}

export async function uploadViharPhoto(token: string, viharId: string, dataUrl: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/vihars/photo', {
    method: 'POST',
    token,
    body: JSON.stringify({ viharId, dataUrl }),
  }));
}

export async function removeViharPhoto(token: string, viharId: string): Promise<Snapshot> {
  return parse(snapshotSchema, await request('/vihars/photo/remove', {
    method: 'POST',
    token,
    body: JSON.stringify({ viharId }),
  }));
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
    const text = await response.text().catch(() => '');
    let payload: unknown = {};
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = {};
      }
    }
    throw new ApiError(messageFrom(payload, response.status), response.status);
  }

  return response.blob();
}

export async function logout(token: string): Promise<void> {
  await request('/logout', { method: 'POST', token, body: '{}' });
}

export const api = {
  login,
  fetchState,
  deleteVihar,
  withdrawRegistration,
  removeParticipant,
  uploadViharPhoto,
  removeViharPhoto,
  fetchViharPhoto,
  logout,
};
