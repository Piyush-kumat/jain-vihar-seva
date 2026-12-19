import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';

const snapshot = {
  currentUserId: 'u1',
  state: {
    users: [{ id: 'u1', name: 'Piyush Kumat', role: 'Super Admin', status: 'approved' }],
    vihars: [
      {
        id: 'v1',
        title: 'Shrirampur Yatra',
        startCity: 'Shrirampur',
        destination: 'Pune',
        startDate: '2026-12-20',
        endDate: '2026-12-22',
        status: 'planned',
        distanceKm: 120,
        createdBy: 'u1',
      },
    ],
    registrations: [{ id: 'r1', viharId: 'v1', userId: 'u1', createdAt: '2026-12-18T10:00:00Z' }],
    attendance: [{ id: 'a1', viharId: 'v1', userId: 'u1', date: '2026-12-20', verified: true, punctual: true }],
    announcements: [],
    saints: [],
    sanghs: [{ id: 'SANGH001', name: 'Shrirampur Jain Sangh' }],
  },
};

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => respond(snapshot));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(respond(snapshot));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function lastCall() {
  const call = fetchMock.mock.calls.at(-1);
  if (!call) throw new Error('fetch was not called');
  return { url: call[0], init: call[1] };
}

describe('api client', () => {
  it('signs in against the existing login endpoint and validates the snapshot', async () => {
    fetchMock.mockResolvedValueOnce(respond({ token: 'session-token', ...snapshot }));

    const result = await api.login({ mobile: '9876543210', password: 'secret' });

    expect(result.token).toBe('session-token');
    expect(result.state.vihars[0]?.title).toBe('Shrirampur Yatra');
    const { url, init } = lastCall();
    expect(url).toBe('/api/login');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ mobile: '9876543210', password: 'secret' });
  });

  it('sends the in-memory token as a bearer header when reading state', async () => {
    const result = await api.fetchState('session-token');

    expect(result.currentUserId).toBe('u1');
    const { url, init } = lastCall();
    expect(url).toBe('/api/state');
    expect(init?.method).toBe('GET');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('posts the confirmed deletion payload to /vihars/delete', async () => {
    fetchMock.mockResolvedValueOnce(respond({ ...snapshot, id: 'v1' }));

    const result = await api.deleteVihar('session-token', 'v1');

    expect(result.state.vihars).toHaveLength(1);
    const { url, init } = lastCall();
    expect(url).toBe('/api/vihars/delete');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ viharId: 'v1' });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('surfaces the API error message and status', async () => {
    fetchMock.mockResolvedValueOnce(respond({ error: 'Only super admins can delete Vihars.' }, 403));

    await expect(api.deleteVihar('session-token', 'v1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Only super admins can delete Vihars.',
    });
  });

  it('rejects a response that does not match the state contract', async () => {
    fetchMock.mockResolvedValueOnce(respond({ ok: true }));

    await expect(api.fetchState('session-token')).rejects.toThrow('unexpected response');
  });

  it('rejects a login whose current user is missing from the state', async () => {
    fetchMock.mockResolvedValueOnce(respond({ token: 'session-token', ...snapshot, currentUserId: 'ghost' }));

    await expect(api.login({ mobile: '9876543210', password: 'secret' })).rejects.toThrow(
      'did not return your account',
    );
  });

  it('turns a network failure into a status-0 ApiError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(api.fetchState('session-token')).rejects.toMatchObject({ status: 0 });
  });

  it('posts the withdrawal payload to /register/withdraw with bearer auth', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        ...snapshot,
        id: 'v1',
        state: { ...snapshot.state, registrations: [], attendance: [] },
      }),
    );

    const result = await api.withdrawRegistration('session-token', 'v1');

    expect(result.state.registrations).toEqual([]);
    const { url, init } = lastCall();
    expect(url).toBe('/api/register/withdraw');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ viharId: 'v1' });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('surfaces errors from /register/withdraw', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({ error: 'Cannot withdraw after attendance has been verified.' }, 409),
    );

    await expect(api.withdrawRegistration('session-token', 'v1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Cannot withdraw after attendance has been verified.',
    });
  });

  it('posts the participant removal payload to /register/remove with bearer auth', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        ...snapshot,
        id: 'v1',
        state: { ...snapshot.state, registrations: [], attendance: [] },
      }),
    );

    const result = await api.removeParticipant('session-token', 'v1', 'u2');

    expect(result.state.registrations).toEqual([]);
    const { url, init } = lastCall();
    expect(url).toBe('/api/register/remove');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ viharId: 'v1', userId: 'u2' });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('surfaces errors from /register/remove', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({ error: 'Only admins can remove participants.' }, 403),
    );

    await expect(api.removeParticipant('session-token', 'v1', 'u2')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Only admins can remove participants.',
    });
  });
});
