import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, clearStateCache, viharShareLink } from './client';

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

function respond(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => respond(snapshot));

beforeEach(() => {
  clearStateCache();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(respond(snapshot));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  clearStateCache();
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

  it('reuses the cached snapshot on 304 Not Modified via ETag / If-None-Match per token', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v1"' }))
      .mockResolvedValueOnce(new Response(null, { status: 304, headers: { ETag: '"snap-v1"' } }))
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-other"' }));

    const first = await api.fetchState('token-a');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();

    const second = await api.fetchState('token-a');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBe('"snap-v1"');
    expect(second).toBe(first);

    // Different token must not receive token-a's ETag.
    await api.fetchState('token-b');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
  });

  it('clears the ETag cache on mutations, 401 responses, and logout', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v1"' }))
      .mockResolvedValueOnce(respond({ ...snapshot, id: 'v1' }))
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v2"' }))
      .mockResolvedValueOnce(respond({ ok: true }))
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v3"' }))
      .mockResolvedValueOnce(respond({ error: 'Expired' }, 401))
      .mockResolvedValueOnce(respond(snapshot, 200));

    await api.fetchState('session-token');
    await api.deleteVihar('session-token', 'v1');
    await api.fetchState('session-token');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();

    await api.logout('session-token');
    await api.fetchState('session-token');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();

    await expect(api.fetchState('session-token')).rejects.toMatchObject({ status: 401 });
    await api.fetchState('session-token');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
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

  it('posts a group photo data URL to /vihars/photo with bearer auth', async () => {
    const dataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    fetchMock.mockResolvedValueOnce(
      respond({
        ...snapshot,
        id: 'v1',
        state: {
          ...snapshot.state,
          vihars: [{ ...snapshot.state.vihars[0], photoVersion: '2026-12-19T12:00:00Z' }],
        },
      }),
    );

    const result = await api.uploadViharPhoto('session-token', 'v1', dataUrl);

    expect(result.state.vihars[0]?.photoVersion).toBe('2026-12-19T12:00:00Z');
    const { url, init } = lastCall();
    expect(url).toBe('/api/vihars/photo');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ viharId: 'v1', dataUrl });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('surfaces errors from /vihars/photo', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({ error: 'Only admins can change the group photo.' }, 403),
    );

    await expect(
      api.uploadViharPhoto('session-token', 'v1', 'data:image/jpeg;base64,/9j/'),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Only admins can change the group photo.',
    });
  });

  it('posts the photo removal payload to /vihars/photo/remove with bearer auth', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        ...snapshot,
        id: 'v1',
        state: {
          ...snapshot.state,
          vihars: [{ ...snapshot.state.vihars[0], photoVersion: null }],
        },
      }),
    );

    const result = await api.removeViharPhoto('session-token', 'v1');

    expect(result.state.vihars[0]?.photoVersion).toBeNull();
    const { url, init } = lastCall();
    expect(url).toBe('/api/vihars/photo/remove');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ viharId: 'v1' });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('fetches an authenticated group photo blob with version cache-buster', async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    fetchMock.mockResolvedValueOnce(
      new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }),
    );

    const blob = await api.fetchViharPhoto('session-token', 'v1', '2026-12-19T12:00:00Z');

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(4);
    const { url, init } = lastCall();
    expect(url).toBe('/api/photo?viharId=v1&v=2026-12-19T12%3A00%3A00Z');
    expect(init?.method).toBe('GET');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
  });

  it('omits the version parameter when fetching a group photo without version', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/png' } }),
    );

    await api.fetchViharPhoto('session-token', 'v1');

    const { url } = lastCall();
    expect(url).toBe('/api/photo?viharId=v1');
  });

  it('throws ApiError when fetching a group photo fails with HTTP or network error', async () => {
    fetchMock.mockResolvedValueOnce(respond({ error: 'No photo for this Vihar.' }, 404));

    await expect(api.fetchViharPhoto('session-token', 'v1', 'v1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'No photo for this Vihar.',
    });

    fetchMock.mockRejectedValueOnce(new TypeError('network down'));

    await expect(api.fetchViharPhoto('session-token', 'v1', 'v1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
    });
  });

  it('posts completion and reopen payloads to /vihars/complete and clears the ETag cache', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v1"' }))
      .mockResolvedValueOnce(
        respond({
          ...snapshot,
          id: 'v1',
          state: {
            ...snapshot.state,
            vihars: [
              {
                ...snapshot.state.vihars[0],
                status: 'completed',
                completedAt: '2026-12-20T10:30:00Z',
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(respond(snapshot, 200, { ETag: '"snap-v2"' }))
      .mockResolvedValueOnce(
        respond({
          ...snapshot,
          id: 'v1',
          state: {
            ...snapshot.state,
            vihars: [
              {
                ...snapshot.state.vihars[0],
                status: 'active',
                completedAt: null,
              },
            ],
          },
        }),
      );

    await api.fetchState('session-token');
    const completed = await api.completeVihar('session-token', 'v1');
    expect(completed.state.vihars[0]?.status).toBe('completed');
    expect(completed.state.vihars[0]?.completedAt).toBe('2026-12-20T10:30:00Z');
    const completeCall = lastCall();
    expect(completeCall.url).toBe('/api/vihars/complete');
    expect(completeCall.init?.method).toBe('POST');
    expect(JSON.parse(String(completeCall.init?.body))).toEqual({ viharId: 'v1', completed: true });
    expect((completeCall.init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');

    // ETag cache must have been invalidated by completeVihar.
    await api.fetchState('session-token');
    expect((lastCall().init?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();

    const reopened = await api.completeVihar('session-token', 'v1', false);
    expect(reopened.state.vihars[0]?.status).toBe('active');
    expect(reopened.state.vihars[0]?.completedAt).toBeNull();
    const reopenCall = lastCall();
    expect(reopenCall.url).toBe('/api/vihars/complete');
    expect(JSON.parse(String(reopenCall.init?.body))).toEqual({ viharId: 'v1', completed: false });
  });

  it('surfaces errors from /vihars/complete', async () => {
    fetchMock.mockResolvedValueOnce(respond({ error: 'Only admins can update Vihar completion.' }, 403));

    await expect(api.completeVihar('session-token', 'v1', true)).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Only admins can update Vihar completion.',
    });
  });

  it('builds URL-encoded share links for Vihars', () => {
    expect(viharShareLink('v1')).toBe('https://vihar-hub-api.vihar-hub.workers.dev/v/v1');
    expect(api.viharShareLink('vihar 1/a')).toBe(
      'https://vihar-hub-api.vihar-hub.workers.dev/v/vihar%201%2Fa',
    );
  });

  it('accepts optional avatarVersion, completion, participant IDs, and saint metadata in snapshots', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        currentUserId: 'u1',
        state: {
          ...snapshot.state,
          users: [
            {
              id: 'u1',
              name: 'Piyush Kumat',
              role: 'Super Admin',
              status: 'approved',
              avatarVersion: '2026-12-19T08:00:00Z',
            },
          ],
          vihars: [
            {
              ...snapshot.state.vihars[0],
              completedAt: '2026-12-20T09:00:00Z',
              registeredUserIds: ['u1', 'u2'],
              presentUserIds: ['u1'],
            },
          ],
          saints: [
            {
              id: 's1',
              name: 'Acharya Shri Mahashraman Ji',
              category: 'sadhu',
              photoVersion: '2026-12-19T08:00:00Z',
            },
            {
              id: 's2',
              name: 'Sadhvi Shri Kanakprabha Ji',
              category: 'sadhvi',
              photoVersion: null,
            },
          ],
        },
      }),
    );

    const parsed = await api.fetchState('session-token');
    expect(parsed.state.users[0]?.avatarVersion).toBe('2026-12-19T08:00:00Z');
    expect(parsed.state.vihars[0]?.completedAt).toBe('2026-12-20T09:00:00Z');
    expect(parsed.state.vihars[0]?.registeredUserIds).toEqual(['u1', 'u2']);
    expect(parsed.state.vihars[0]?.presentUserIds).toEqual(['u1']);
    expect(parsed.state.saints[0]).toMatchObject({
      id: 's1',
      category: 'sadhu',
      photoVersion: '2026-12-19T08:00:00Z',
    });
    expect(parsed.state.saints[1]).toMatchObject({
      id: 's2',
      category: 'sadhvi',
      photoVersion: null,
    });
  });
});
