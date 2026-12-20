import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, 'ascii');
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crcBytes]);
}

function createSamplePng(width = 64, height = 48): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = row + 1 + x * 3;
      raw[px] = 250;
      raw[px + 1] = 82 + ((x * 2) % 120);
      raw[px + 2] = 15 + ((y * 3) % 120);
    }
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const SAMPLE_PNG = createSamplePng();

type User = {
  id: string;
  name: string;
  role: string;
  mobile?: string;
  city?: string;
};

type Vihar = {
  id: string;
  title: string;
  startCity?: string | null;
  destination?: string | null;
  startDate: string;
  endDate: string;
  status?: string;
  participants?: number;
  distanceKm?: number | null;
  createdBy?: string | null;
  photoVersion?: string | null;
  completedAt?: string | null;
  sadhuName?: string | null;
  sadhuCount?: number | null;
  sadhviName?: string | null;
  sadhviCount?: number | null;
  startSlot?: string | null;
  schedule?: string | null;
};

type Registration = {
  id?: string;
  viharId: string;
  userId: string;
  createdAt?: string;
};

type Attendance = {
  id?: string;
  viharId: string;
  userId: string;
  date: string;
  verified?: boolean;
  punctual?: boolean;
};

const TOKEN = 'test-session-token';

const USERS: User[] = [
  { id: 'u-admin', name: 'Asha Shah', role: 'Super Admin', mobile: '9876543210', city: 'Pune' },
  { id: 'u-seva', name: 'Rohan Mehta', role: 'Seva Coordinator', mobile: '9876500001', city: 'Mumbai' },
  { id: 'u-sevak', name: 'Meera Jain', role: 'Sevak', mobile: '9876500002', city: 'Nashik' },
];

const VIHARS: Vihar[] = [
  {
    id: 'v-1',
    title: 'Sunrise Yatra',
    startCity: 'Pune',
    destination: 'Nashik',
    startDate: '2026-12-17',
    endDate: '2026-12-22',
    status: 'active',
    participants: 128,
    distanceKm: 210,
    createdBy: 'u-admin',
    sadhuName: 'Acharya Shri Mahashraman Ji',
    sadhuCount: 5,
    sadhviName: 'Sadhvi Shri Vishrutvibha Ji',
    sadhviCount: 3,
    startSlot: 'morning',
  },
  {
    id: 'v-2',
    title: 'Monsoon Padyatra',
    startCity: 'Mumbai',
    destination: 'Palghar',
    startDate: '2027-01-10',
    endDate: '2027-01-14',
    status: 'planned',
    participants: 64,
    distanceKm: 95,
    createdBy: 'u-admin',
    sadhviName: 'Sadhvi Shri Kanakprabha Ji',
    sadhviCount: 1,
    startSlot: 'afternoon',
  },
  {
    id: 'v-3',
    title: 'Winter Sangh',
    startCity: 'Surat',
    destination: 'Dharampur',
    startDate: '2026-11-02',
    endDate: '2026-11-08',
    status: 'completed',
    participants: 42,
    distanceKm: 130,
    createdBy: 'u-admin',
    startSlot: 'evening',
  },
];

const REGISTRATIONS: Registration[] = [
  { id: 'r-1', viharId: 'v-1', userId: 'u-admin' },
  { id: 'r-2', viharId: 'v-1', userId: 'u-seva' },
  { id: 'r-3', viharId: 'v-1', userId: 'u-sevak' },
  { id: 'r-4', viharId: 'v-2', userId: 'u-admin' },
  { id: 'r-5', viharId: 'v-2', userId: 'u-seva' },
  { id: 'r-6', viharId: 'v-3', userId: 'u-admin' },
  { id: 'r-7', viharId: 'v-3', userId: 'u-seva' },
];

const ATTENDANCE: Attendance[] = [
  { id: 'a-1', viharId: 'v-1', userId: 'u-sevak', date: '2026-12-17', verified: true },
];

type MockOptions = {
  userId?: string;
  users?: User[];
  vihars?: Vihar[];
  registrations?: Registration[];
  attendance?: Attendance[];
  photos?: Record<string, { mime: string; bytes: Buffer }>;
  loginError?: { status: number; message: string };
  deleteError?: { status: number; message: string };
  completeError?: { status: number; message: string };
  removeError?: { status: number; message: string };
  withdrawError?: { status: number; message: string };
  photoUploadError?: { status: number; message: string };
  photoRemoveError?: { status: number; message: string };
};

type MockApi = {
  state: {
    loginCalls: number;
    stateCalls: number;
    logoutCalls: number;
    deleteCalls: Array<{ viharId: string; authorization: string | null }>;
    completeCalls: Array<{ viharId: string; completed: boolean; authorization: string | null }>;
    removeCalls: Array<{ viharId: string; userId: string; authorization: string | null }>;
    withdrawCalls: Array<{ viharId: string; authorization: string | null }>;
    photoUploadCalls: Array<{ viharId: string; dataUrl: string; authorization: string | null }>;
    photoRemoveCalls: Array<{ viharId: string; authorization: string | null }>;
    photoFetchCalls: Array<{ viharId: string; version: string | null; authorization: string | null }>;
    lastLoginBody: { mobile?: string; password?: string } | null;
    vihars: Vihar[];
    registrations: Registration[];
    attendance: Attendance[];
  };
  snapshot: () => {
    currentUserId: string;
    state: {
      users: User[];
      vihars: Vihar[];
      registrations: Registration[];
      attendance: Attendance[];
      announcements: unknown[];
      saints: unknown[];
      sanghs: Array<{ id: string; name: string; city?: string }>;
    };
  };
};

async function mockApi(page: Page, options: MockOptions = {}): Promise<MockApi> {
  const photoStore = new Map<string, { mime: string; bytes: Buffer }>(
    Object.entries(options.photos ?? {}).map(([viharId, photo]) => [viharId, { ...photo }]),
  );
  let photoCounter = 0;

  const mock: MockApi = {
    state: {
      loginCalls: 0,
      stateCalls: 0,
      logoutCalls: 0,
      deleteCalls: [],
      completeCalls: [],
      removeCalls: [],
      withdrawCalls: [],
      photoUploadCalls: [],
      photoRemoveCalls: [],
      photoFetchCalls: [],
      lastLoginBody: null,
      vihars: (options.vihars ?? VIHARS).map(vihar => ({ ...vihar })),
      registrations: (options.registrations ?? REGISTRATIONS).map(reg => ({ ...reg })),
      attendance: (options.attendance ?? ATTENDANCE).map(att => ({ ...att })),
    },
    snapshot: () => ({
      currentUserId: options.userId ?? 'u-admin',
      state: {
        users: options.users ?? USERS,
        vihars: mock.state.vihars,
        registrations: mock.state.registrations,
        attendance: mock.state.attendance,
        announcements: [],
        saints: [],
        sanghs: [{ id: 's-1', name: 'Pune Sangh', city: 'Pune' }],
      },
    }),
  };

  const json = (status: number, body: unknown) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request();
    const parsedUrl = new URL(request.url());
    const path = parsedUrl.pathname.replace(/^\/api/, '');
    const method = request.method();
    const authorization = request.headers()['authorization'] ?? null;

    if (path === '/login' && method === 'POST') {
      mock.state.loginCalls += 1;
      mock.state.lastLoginBody = request.postDataJSON() as { mobile?: string; password?: string };
      if (options.loginError) {
        return route.fulfill(json(options.loginError.status, { error: options.loginError.message }));
      }
      return route.fulfill(json(200, { token: TOKEN, ...mock.snapshot() }));
    }

    if (authorization !== `Bearer ${TOKEN}`) {
      return route.fulfill(json(401, { error: 'Your session has expired. Sign in again.' }));
    }

    if (path === '/state' && method === 'GET') {
      mock.state.stateCalls += 1;
      return route.fulfill(json(200, mock.snapshot()));
    }

    if (path === '/photo' && method === 'GET') {
      const viharId = parsedUrl.searchParams.get('viharId') ?? '';
      const version = parsedUrl.searchParams.get('v');
      mock.state.photoFetchCalls.push({ viharId, version, authorization });
      const stored = photoStore.get(viharId);
      if (!stored) {
        return route.fulfill(json(404, { error: 'No photo for this Vihar.' }));
      }
      return route.fulfill({
        status: 200,
        contentType: stored.mime,
        body: stored.bytes,
      });
    }

    if (path === '/vihars/photo' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string; dataUrl: string };
      mock.state.photoUploadCalls.push({ viharId: body.viharId, dataUrl: body.dataUrl, authorization });
      if (options.photoUploadError) {
        return route.fulfill(json(options.photoUploadError.status, { error: options.photoUploadError.message }));
      }
      const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl || '');
      if (!match) {
        return route.fulfill(json(400, { error: 'Choose a JPEG, PNG or WebP photo.' }));
      }
      const mime = match[1] === 'jpg' ? 'image/jpeg' : `image/${match[1]}`;
      photoStore.set(body.viharId, { mime, bytes: Buffer.from(match[2], 'base64') });
      photoCounter += 1;
      const version = `2026-12-19T12:00:0${photoCounter}Z`;
      mock.state.vihars = mock.state.vihars.map(vihar =>
        vihar.id === body.viharId ? { ...vihar, photoVersion: version } : vihar,
      );
      return route.fulfill(json(200, { ...mock.snapshot(), id: body.viharId }));
    }

    if (path === '/vihars/photo/remove' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string };
      mock.state.photoRemoveCalls.push({ viharId: body.viharId, authorization });
      if (options.photoRemoveError) {
        return route.fulfill(json(options.photoRemoveError.status, { error: options.photoRemoveError.message }));
      }
      photoStore.delete(body.viharId);
      mock.state.vihars = mock.state.vihars.map(vihar =>
        vihar.id === body.viharId ? { ...vihar, photoVersion: null } : vihar,
      );
      return route.fulfill(json(200, { ...mock.snapshot(), id: body.viharId }));
    }

    if (path === '/vihars/delete' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string };
      mock.state.deleteCalls.push({ viharId: body.viharId, authorization });
      if (options.deleteError) {
        return route.fulfill(json(options.deleteError.status, { error: options.deleteError.message }));
      }
      photoStore.delete(body.viharId);
      mock.state.vihars = mock.state.vihars.filter(vihar => vihar.id !== body.viharId);
      mock.state.registrations = mock.state.registrations.filter(reg => reg.viharId !== body.viharId);
      mock.state.attendance = mock.state.attendance.filter(att => att.viharId !== body.viharId);
      return route.fulfill(json(200, mock.snapshot()));
    }

    if (path === '/vihars/complete' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string; completed: boolean };
      mock.state.completeCalls.push({
        viharId: body.viharId,
        completed: Boolean(body.completed),
        authorization,
      });
      if (options.completeError) {
        return route.fulfill(json(options.completeError.status, { error: options.completeError.message }));
      }
      const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
      mock.state.vihars = mock.state.vihars.map(vihar => {
        if (vihar.id !== body.viharId) return vihar;
        if (body.completed) {
          return { ...vihar, status: 'completed', completedAt: '2026-12-20T10:00:00Z' };
        }
        const status = vihar.endDate < today ? 'completed' : vihar.startDate <= today ? 'active' : 'planned';
        return { ...vihar, status, completedAt: null };
      });
      return route.fulfill(json(200, { ...mock.snapshot(), id: body.viharId }));
    }

    if (path === '/register/remove' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string; userId: string };
      mock.state.removeCalls.push({ viharId: body.viharId, userId: body.userId, authorization });
      if (options.removeError) {
        return route.fulfill(json(options.removeError.status, { error: options.removeError.message }));
      }
      const before = mock.state.registrations.length;
      mock.state.registrations = mock.state.registrations.filter(
        reg => !(reg.viharId === body.viharId && reg.userId === body.userId),
      );
      mock.state.attendance = mock.state.attendance.filter(
        att => !(att.viharId === body.viharId && att.userId === body.userId),
      );
      if (mock.state.registrations.length < before) {
        mock.state.vihars = mock.state.vihars.map(vihar =>
          vihar.id === body.viharId && typeof vihar.participants === 'number'
            ? { ...vihar, participants: Math.max(0, vihar.participants - 1) }
            : vihar,
        );
      }
      return route.fulfill(json(200, { ...mock.snapshot(), id: body.viharId }));
    }

    if (path === '/register/withdraw' && method === 'POST') {
      const body = request.postDataJSON() as { viharId: string };
      mock.state.withdrawCalls.push({ viharId: body.viharId, authorization });
      if (options.withdrawError) {
        return route.fulfill(json(options.withdrawError.status, { error: options.withdrawError.message }));
      }
      const currentUserId = options.userId ?? 'u-admin';
      const before = mock.state.registrations.length;
      mock.state.registrations = mock.state.registrations.filter(
        reg => !(reg.viharId === body.viharId && reg.userId === currentUserId),
      );
      mock.state.attendance = mock.state.attendance.filter(
        att => !(att.viharId === body.viharId && att.userId === currentUserId),
      );
      if (mock.state.registrations.length < before) {
        mock.state.vihars = mock.state.vihars.map(vihar =>
          vihar.id === body.viharId && typeof vihar.participants === 'number'
            ? { ...vihar, participants: Math.max(0, vihar.participants - 1) }
            : vihar,
        );
      }
      return route.fulfill(json(200, { ...mock.snapshot(), id: body.viharId }));
    }

    if (path === '/logout' && method === 'POST') {
      mock.state.logoutCalls += 1;
      return route.fulfill(json(200, { ok: true }));
    }

    return route.fulfill(json(404, { error: `Unmocked ${method} ${path}` }));
  });

  return mock;
}

async function signIn(page: Page, mobile = '9876543210', password = 'correct-horse') {
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Vihars', level: 1 })).toBeVisible();
}

function viharRow(page: Page, title: string) {
  return page.getByRole('row').filter({ hasText: title });
}

test.describe('Admin console', () => {
  test('signs in with the mocked API and lists Vihars', async ({ page, isMobile }) => {
    const mock = await mockApi(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Run the Vihar list from your browser.' })).toBeVisible();
    await signIn(page);

    expect(mock.state.loginCalls).toBe(1);
    expect(mock.state.lastLoginBody).toEqual({ mobile: '9876543210', password: 'correct-horse' });
    if (!isMobile) await expect(page.getByText('Asha Shah')).toBeVisible();
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();
    await expect(viharRow(page, 'Winter Sangh')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(4);
    await expect(page.getByText('Vihar directory').locator('..').getByText('3', { exact: true })).toBeVisible();
  });

  test('shows the API error when sign in is rejected', async ({ page }) => {
    const mock = await mockApi(page, {
      loginError: { status: 401, message: 'Invalid mobile number or password.' },
    });
    await page.goto('/');

    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByLabel('Password', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('alert')).toHaveText('Invalid mobile number or password.');
    expect(mock.state.loginCalls).toBe(1);
    await expect(page.getByRole('heading', { name: 'Vihars', level: 1 })).toHaveCount(0);
  });

  test('validates the mobile number before calling the API', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');

    await page.getByLabel('Mobile number').fill('12345');
    await page.getByLabel('Password', { exact: true }).fill('secret');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByText('Enter a 10-digit mobile number.')).toBeVisible();
    expect(mock.state.loginCalls).toBe(0);
  });

  test('filters Vihars by search and status', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await page.getByPlaceholder('Search Vihar or route').fill('nashik');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();

    await page.getByPlaceholder('Search Vihar or route').fill('');
    await page.getByLabel('Filter by status').selectOption('planned');
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();
    await expect(viharRow(page, 'Sunrise Yatra')).toHaveCount(0);
    await expect(viharRow(page, 'Winter Sangh')).toHaveCount(0);
  });

  test('deletes a Vihar after typing DELETE to confirm', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Delete' }).click();

    const dialog = page.getByRole('dialog', { name: 'Delete this Vihar?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Sunrise Yatra');

    const confirm = dialog.getByRole('button', { name: 'Delete Vihar' });
    await expect(confirm).toBeDisabled();

    await dialog.getByLabel('Type DELETE to confirm').fill('DEL');
    await expect(confirm).toBeDisabled();

    await dialog.getByLabel('Type DELETE to confirm').fill('delete');
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('“Sunrise Yatra” was deleted.');
    await expect(viharRow(page, 'Sunrise Yatra')).toHaveCount(0);
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();
    expect(mock.state.deleteCalls).toEqual([{ viharId: 'v-1', authorization: `Bearer ${TOKEN}` }]);
    expect(mock.state.vihars.map(vihar => vihar.id)).toEqual(['v-2', 'v-3']);
  });

  test('cancels deletion without sending a request', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Monsoon Padyatra').getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this Vihar?' });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    expect(mock.state.deleteCalls).toHaveLength(0);
  });

  test('closes the delete dialog with Escape without deleting', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Winter Sangh').getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this Vihar?' });
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(viharRow(page, 'Winter Sangh')).toBeVisible();
    expect(mock.state.deleteCalls).toHaveLength(0);
  });

  test('shows the delete error inside the dialog and keeps the Vihar', async ({ page }) => {
    const mock = await mockApi(page, {
      deleteError: { status: 500, message: 'Could not delete right now.' },
    });
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this Vihar?' });
    await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
    await dialog.getByRole('button', { name: 'Delete Vihar' }).click();

    await expect(dialog.getByRole('alert')).toHaveText('Could not delete right now.');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();
    expect(mock.state.deleteCalls).toHaveLength(1);
  });

  test('locks delete for non Super Admin accounts', async ({ page }) => {
    await mockApi(page, { userId: 'u-seva' });
    await page.goto('/');
    await signIn(page, '9876500001', 'seva-password');

    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();
    const locked = viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Locked' });
    await expect(locked).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Delete / })).toHaveCount(0);
  });

  test('signs out and returns to the login screen', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await page.getByRole('button', { name: 'Sign out' }).click();

    await expect(page.getByRole('heading', { name: 'Run the Vihar list from your browser.' })).toBeVisible();
    expect(mock.state.logoutCalls).toBe(1);
    await expect(page.getByRole('heading', { name: 'Vihars', level: 1 })).toHaveCount(0);
  });

  test('keeps the login and console inside the viewport without page overflow', async ({ page, isMobile }) => {
    await mockApi(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Run the Vihar list from your browser.' })).toBeVisible();

    const loginOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(loginOverflow, 'login page overflows horizontally').toBeLessThanOrEqual(0);

    await signIn(page);
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();

    const consoleOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(consoleOverflow, 'console page overflows horizontally').toBeLessThanOrEqual(0);

    const tableScroller = await page.locator('section .overflow-x-auto').evaluate(element => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    // The directory is table-fixed and fits the viewport at every breakpoint, on a
    // phone it drops the Dates/Status/Sevaks columns into the Vihar cell instead of
    // scrolling sideways.
    expect(tableScroller.scrollWidth).toBeLessThanOrEqual(tableScroller.clientWidth);
    if (isMobile) {
      await expect(page.getByRole('columnheader', { name: 'Dates' })).toBeHidden();
      await expect(page.getByRole('columnheader', { name: 'Status' })).toBeHidden();
      await expect(page.getByRole('columnheader', { name: 'Vihar' })).toBeVisible();
    }
  });

  test('keeps the delete dialog within a mobile viewport', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile-only layout check');
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this Vihar?' });
    await expect(dialog).toBeVisible();

    const viewport = page.viewportSize();
    const box = await dialog.boundingBox();
    expect(viewport).not.toBeNull();
    expect(box).not.toBeNull();
    if (!viewport || !box) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('allows an admin to open the roster and remove a participant after confirmation', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();

    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('128 sevaks');
    await expect(dialog).toContainText('Asha Shah');
    await expect(dialog).toContainText('Rohan Mehta');
    await expect(dialog).toContainText('Meera Jain');
    await expect(dialog).toContainText('Verified');

    await dialog.getByRole('button', { name: 'Remove Rohan Mehta' }).click();
    await expect(dialog).toContainText('Any check-ins for this Vihar will also be removed.');
    await dialog.getByRole('button', { name: 'Confirm remove' }).click();

    await expect(dialog).not.toContainText('Rohan Mehta');
    await expect(dialog).toContainText('127 sevaks');
    await expect(page.getByRole('status')).toContainText('“Rohan Mehta” was removed from “Sunrise Yatra”.');
    expect(mock.state.removeCalls).toEqual([
      { viharId: 'v-1', userId: 'u-seva', authorization: `Bearer ${TOKEN}` },
    ]);

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(viharRow(page, 'Sunrise Yatra')).toContainText('127');
  });

  test('protects the organiser row and makes completed Vihar rosters read-only', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const activeDialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(activeDialog).toBeVisible();

    const organiserRow = activeDialog.getByRole('listitem').filter({ hasText: 'Asha Shah' });
    await expect(organiserRow).toContainText('Organiser');
    await expect(organiserRow.getByRole('button')).toHaveCount(0);
    await expect(activeDialog.getByRole('button', { name: 'Remove Asha Shah' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(activeDialog).toHaveCount(0);

    await viharRow(page, 'Winter Sangh').getByRole('button', { name: 'Manage sevaks for Winter Sangh' }).click();
    const completedDialog = page.getByRole('dialog', { name: 'Winter Sangh' });
    await expect(completedDialog).toBeVisible();
    await expect(completedDialog).toContainText('This Vihar has ended. Its roster is read-only.');
    await expect(completedDialog).toContainText('Rohan Mehta');
    await expect(completedDialog.getByRole('button', { name: /^Remove / })).toHaveCount(0);
    await expect(completedDialog.getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
  });

  test('shows the remove error inside the participants dialog and keeps the participant', async ({ page }) => {
    const mock = await mockApi(page, {
      removeError: { status: 500, message: 'Could not remove sevak right now.' },
    });
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Remove Rohan Mehta' }).click();
    await dialog.getByRole('button', { name: 'Confirm remove' }).click();

    await expect(dialog.getByRole('alert')).toHaveText('Could not remove sevak right now.');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Rohan Mehta');
    expect(mock.state.removeCalls).toHaveLength(1);
  });

  test('allows a non-admin participant to self-withdraw without removing others', async ({ page }) => {
    const mock = await mockApi(page, { userId: 'u-seva' });
    await page.goto('/');
    await signIn(page, '9876500001', 'seva-password');

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    await expect(dialog.getByRole('button', { name: /^Remove / })).toHaveCount(0);
    const selfRow = dialog.getByRole('listitem').filter({ hasText: 'Rohan Mehta' });
    await expect(selfRow).toContainText('You');

    await selfRow.getByRole('button', { name: 'Withdraw' }).click();
    await dialog.getByRole('button', { name: 'Confirm withdraw' }).click();

    await expect(dialog).not.toContainText('Rohan Mehta');
    await expect(dialog).toContainText('127 sevaks');
    await expect(page.getByRole('status')).toContainText('You withdrew from “Sunrise Yatra”.');
    expect(mock.state.withdrawCalls).toEqual([{ viharId: 'v-1', authorization: `Bearer ${TOKEN}` }]);
  });

  test('keeps the participants dialog within a mobile viewport without horizontal overflow', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile-only layout check');
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    const checkFits = async () => {
      const viewport = page.viewportSize();
      const box = await dialog.boundingBox();
      expect(viewport).not.toBeNull();
      expect(box).not.toBeNull();
      if (!viewport || !box) return;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);

      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(pageOverflow, 'page overflows horizontally while participants dialog is open').toBeLessThanOrEqual(0);

      const dialogOverflow = await dialog.evaluate(element => element.scrollWidth - element.clientWidth);
      expect(dialogOverflow, 'participants dialog overflows horizontally').toBeLessThanOrEqual(0);
    };

    await checkFits();

    await dialog.getByRole('button', { name: 'Remove Rohan Mehta' }).click();
    await expect(dialog.getByRole('button', { name: 'Confirm remove' })).toBeVisible();
    await checkFits();

    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await dialog.getByRole('tab', { name: /Group photo/i }).click();
    await expect(dialog).toContainText('Choose an image or press Ctrl+V / Cmd+V to paste a photo');
    await checkFits();

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('allows an admin to upload a group photo file, preview it, and remove it after confirmation', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('tab', { name: /Group photo/i }).click();
    await expect(dialog).toContainText('Choose an image or press Ctrl+V / Cmd+V to paste a photo');

    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'sunrise-group.png',
      mimeType: 'image/png',
      buffer: SAMPLE_PNG,
    });

    await expect(page.getByRole('status')).toContainText('Group photo updated for “Sunrise Yatra”.');
    expect(mock.state.photoUploadCalls).toHaveLength(1);
    expect(mock.state.photoUploadCalls[0]?.viharId).toBe('v-1');
    expect(mock.state.photoUploadCalls[0]?.authorization).toBe(`Bearer ${TOKEN}`);
    expect(mock.state.photoUploadCalls[0]?.dataUrl).toMatch(/^data:image\/(jpeg|png|webp);base64,/);

    const preview = dialog.getByRole('img', { name: 'Group photo for Sunrise Yatra' });
    await expect(preview).toBeVisible();
    await expect.poll(async () => preview.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(dialog.getByRole('link', { name: 'Download photo' })).toBeVisible();
    expect(mock.state.photoFetchCalls).toEqual([
      { viharId: 'v-1', version: '2026-12-19T12:00:01Z', authorization: `Bearer ${TOKEN}` },
    ]);

    await dialog.getByRole('button', { name: 'Remove photo' }).click();
    await expect(dialog).toContainText('Remove the group photo for Sunrise Yatra?');
    await dialog.getByRole('button', { name: 'Confirm remove photo' }).click();

    await expect(page.getByRole('status')).toContainText('Group photo removed from “Sunrise Yatra”.');
    await expect(preview).toHaveCount(0);
    expect(mock.state.photoRemoveCalls).toEqual([{ viharId: 'v-1', authorization: `Bearer ${TOKEN}` }]);
  });

  test('allows an admin to paste a group photo from the clipboard on the Group photo tab', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('tab', { name: /Group photo/i }).click();

    await page.evaluate(base64 => {
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      const file = new File([bytes], 'pasted-group.png', { type: 'image/png' });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dataTransfer,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(pasteEvent);
    }, SAMPLE_PNG.toString('base64'));

    await expect(page.getByRole('status')).toContainText('Group photo updated for “Sunrise Yatra”.');
    expect(mock.state.photoUploadCalls).toHaveLength(1);
    expect(mock.state.photoUploadCalls[0]?.viharId).toBe('v-1');

    const preview = dialog.getByRole('img', { name: 'Group photo for Sunrise Yatra' });
    await expect(preview).toBeVisible();
    await expect.poll(async () => preview.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  });

  test('shows a read-only group photo view for non-admin accounts', async ({ page }) => {
    const viharsWithPhoto = VIHARS.map(vihar =>
      vihar.id === 'v-1' ? { ...vihar, photoVersion: '2026-12-19T09:00:00Z' } : vihar,
    );
    await mockApi(page, {
      userId: 'u-seva',
      vihars: viharsWithPhoto,
      photos: {
        'v-1': { mime: 'image/png', bytes: SAMPLE_PNG },
      },
    });
    await page.goto('/');
    await signIn(page, '9876500001', 'seva-password');

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const withPhotoDialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(withPhotoDialog).toBeVisible();

    await withPhotoDialog.getByRole('tab', { name: /Group photo/i }).click();
    const preview = withPhotoDialog.getByRole('img', { name: 'Group photo for Sunrise Yatra' });
    await expect(preview).toBeVisible();
    await expect.poll(async () => preview.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(withPhotoDialog.getByRole('link', { name: 'Download photo' })).toBeVisible();
    await expect(withPhotoDialog.getByRole('button', { name: /Choose photo|Replace photo|Remove photo/i })).toHaveCount(0);
    await expect(withPhotoDialog.locator('input[type="file"]')).toHaveCount(0);

    await withPhotoDialog.getByRole('button', { name: 'Close' }).click();
    await expect(withPhotoDialog).toHaveCount(0);

    await viharRow(page, 'Monsoon Padyatra').getByRole('button', { name: 'Manage sevaks for Monsoon Padyatra' }).click();
    const emptyPhotoDialog = page.getByRole('dialog', { name: 'Monsoon Padyatra' });
    await expect(emptyPhotoDialog).toBeVisible();

    await emptyPhotoDialog.getByRole('tab', { name: /Group photo/i }).click();
    await expect(emptyPhotoDialog).toContainText('No group photo uploaded yet.');
    await expect(emptyPhotoDialog.getByRole('button', { name: /Choose photo|Replace photo|Remove photo/i })).toHaveCount(0);
    await expect(emptyPhotoDialog.locator('input[type="file"]')).toHaveCount(0);
  });

  test('displays separate Sadhu Ji and Sadhvi Ji details and start slots in the console and dialog, supports searching them, and keeps mobile layout overflow-free', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await expect(page.getByRole('row')).toHaveCount(4);

    const sunriseRow = viharRow(page, 'Sunrise Yatra');
    await expect(
      sunriseRow.locator('p', { hasText: 'Sadhu Ji: Acharya Shri Mahashraman Ji · 5 Sadhus' }),
    ).toBeVisible();
    await expect(
      sunriseRow.locator('p', { hasText: 'Sadhvi Ji: Sadhvi Shri Vishrutvibha Ji · 3 Sadhvis' }),
    ).toBeVisible();
    await expect(sunriseRow).not.toContainText('Sadhu / Sadhvi');
    await expect(sunriseRow).toContainText('Morning');

    const monsoonRow = viharRow(page, 'Monsoon Padyatra');
    await expect(
      monsoonRow.locator('p', { hasText: 'Sadhvi Ji: Sadhvi Shri Kanakprabha Ji · 1 Sadhvi' }),
    ).toBeVisible();
    await expect(monsoonRow).not.toContainText('Sadhu Ji:');
    await expect(monsoonRow).not.toContainText('Sadhu / Sadhvi');
    await expect(monsoonRow).toContainText('Afternoon');

    const winterRow = viharRow(page, 'Winter Sangh');
    await expect(winterRow).toContainText('Evening');
    await expect(winterRow).not.toContainText('Sadhu Ji:');
    await expect(winterRow).not.toContainText('Sadhvi Ji:');
    await expect(winterRow).not.toContainText('Sadhu / Sadhvi');

    const consoleOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(consoleOverflow, 'console overflows horizontally with Sadhu/Sadhvi/slot metadata').toBeLessThanOrEqual(0);

    const tableScroller = await page.locator('section .overflow-x-auto').evaluate(element => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(tableScroller.scrollWidth).toBeLessThanOrEqual(tableScroller.clientWidth);

    const search = page.getByPlaceholder('Search Vihar or route');
    await search.fill('mahashraman');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();

    await search.fill('vishrutvibha');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();

    await search.fill('kanakprabha');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();

    await search.fill('afternoon');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Monsoon Padyatra')).toBeVisible();

    await search.fill('evening');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(viharRow(page, 'Winter Sangh')).toBeVisible();

    await search.fill('');
    await expect(page.getByRole('row')).toHaveCount(4);

    await sunriseRow.getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.locator('p', { hasText: 'Sadhu Ji: Acharya Shri Mahashraman Ji · 5 Sadhus' }),
    ).toBeVisible();
    await expect(
      dialog.locator('p', { hasText: 'Sadhvi Ji: Sadhvi Shri Vishrutvibha Ji · 3 Sadhvis' }),
    ).toBeVisible();
    await expect(dialog).not.toContainText('Sadhu / Sadhvi');
    await expect(dialog).toContainText('Morning');

    const dialogOverflow = await dialog.evaluate(element => element.scrollWidth - element.clientWidth);
    expect(dialogOverflow, 'participants dialog overflows horizontally with Sadhu/Sadhvi/slot metadata').toBeLessThanOrEqual(0);
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(pageOverflow, 'page overflows horizontally while dialog shows Sadhu/Sadhvi/slot metadata').toBeLessThanOrEqual(0);

    await dialog.getByRole('tab', { name: /Group photo/i }).click();
    await expect(
      dialog.locator('p', { hasText: 'Sadhu Ji: Acharya Shri Mahashraman Ji · 5 Sadhus' }),
    ).toBeVisible();
    await expect(
      dialog.locator('p', { hasText: 'Sadhvi Ji: Sadhvi Shri Vishrutvibha Ji · 3 Sadhvis' }),
    ).toBeVisible();
    await expect(dialog).toContainText('Morning');

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);

    await monsoonRow.getByRole('button', { name: 'Manage sevaks for Monsoon Padyatra' }).click();
    const sadhviOnlyDialog = page.getByRole('dialog', { name: 'Monsoon Padyatra' });
    await expect(sadhviOnlyDialog).toBeVisible();
    await expect(
      sadhviOnlyDialog.locator('p', { hasText: 'Sadhvi Ji: Sadhvi Shri Kanakprabha Ji · 1 Sadhvi' }),
    ).toBeVisible();
    await expect(sadhviOnlyDialog).not.toContainText('Sadhu Ji:');
    await sadhviOnlyDialog.getByRole('button', { name: 'Close' }).click();
    await expect(sadhviOnlyDialog).toHaveCount(0);
  });

  test('renders only Sadhu Ji when Sadhvi details are absent', async ({ page }) => {
    const sadhuOnlyVihars: Vihar[] = [
      {
        ...VIHARS[0]!,
        sadhuName: 'Muni Shri Praman Sagar Ji',
        sadhuCount: 1,
        sadhviName: null,
        sadhviCount: null,
      },
    ];
    await mockApi(page, { vihars: sadhuOnlyVihars });
    await page.goto('/');
    await signIn(page);

    const row = viharRow(page, 'Sunrise Yatra');
    await expect(row.locator('p', { hasText: 'Sadhu Ji: Muni Shri Praman Sagar Ji · 1 Sadhu' })).toBeVisible();
    await expect(row).not.toContainText('Sadhvi Ji:');
    await expect(row).not.toContainText('Sadhu / Sadhvi');

    await row.getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('p', { hasText: 'Sadhu Ji: Muni Shri Praman Sagar Ji · 1 Sadhu' })).toBeVisible();
    await expect(dialog).not.toContainText('Sadhvi Ji:');
  });

  test('supports ArrowLeft/ArrowRight keyboard tab navigation and keeps status toasts within viewport bounds', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Manage sevaks for Sunrise Yatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunrise Yatra' });
    await expect(dialog).toBeVisible();

    const sevaksTab = dialog.getByRole('tab', { name: /Sevaks/i });
    const photoTab = dialog.getByRole('tab', { name: /Group photo/i });
    await sevaksTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(photoTab).toHaveAttribute('aria-selected', 'true');
    await expect(dialog).toContainText('Choose an image or press Ctrl+V / Cmd+V to paste a photo');

    await page.keyboard.press('ArrowLeft');
    await expect(sevaksTab).toHaveAttribute('aria-selected', 'true');

    await dialog.getByRole('button', { name: 'Remove Rohan Mehta' }).click();
    await dialog.getByRole('button', { name: 'Confirm remove' }).click();

    const toastStatus = page.getByRole('status');
    await expect(toastStatus).toContainText('“Rohan Mehta” was removed from “Sunrise Yatra”.');

    const viewport = page.viewportSize();
    const toastBox = await toastStatus.boundingBox();
    expect(viewport).not.toBeNull();
    expect(toastBox).not.toBeNull();
    if (viewport && toastBox) {
      expect(toastBox.x).toBeGreaterThanOrEqual(0);
      expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(viewport.width + 1);
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, 'page overflows horizontally while status toast is visible').toBeLessThanOrEqual(0);
  });

  test('copies a Vihar share link from both the row and dialog with a toast notification', async ({ page }) => {
    await page.addInitScript(() => {
      const copied: string[] = [];
      (window as unknown as { __copiedLinks?: string[] }).__copiedLinks = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copied.push(text);
          },
        },
      });
    });

    await mockApi(page);
    await page.goto('/');
    await signIn(page);

    await viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Copy Share Link for Sunrise Yatra' }).click();
    await expect(page.getByRole('status')).toContainText('Share link copied for “Sunrise Yatra”.');

    await viharRow(page, 'Monsoon Padyatra').getByRole('button', { name: 'Manage sevaks for Monsoon Padyatra' }).click();
    const dialog = page.getByRole('dialog', { name: 'Monsoon Padyatra' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Copy Share Link for Monsoon Padyatra' }).click();
    await expect(page.getByRole('status')).toContainText('Share link copied for “Monsoon Padyatra”.');

    const copied = await page.evaluate(() => (window as unknown as { __copiedLinks?: string[] }).__copiedLinks ?? []);
    expect(copied).toEqual([
      'https://vihar-hub-api.vihar-hub.workers.dev/v/v-1',
      'https://vihar-hub-api.vihar-hub.workers.dev/v/v-2',
    ]);
  });

  test('lets admins mark an active/planned Vihar done and reopen it before endDate', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/');
    await signIn(page);

    const sunriseRow = viharRow(page, 'Sunrise Yatra');
    const winterRow = viharRow(page, 'Winter Sangh');

    // Naturally ended Vihar has neither Mark Done nor Reopen.
    await expect(winterRow.getByRole('button', { name: /Mark Done/ })).toHaveCount(0);
    await expect(winterRow.getByRole('button', { name: /Reopen/ })).toHaveCount(0);

    // Mark active Vihar done -> immediately switches to Completed and reveals Reopen.
    await sunriseRow.getByRole('button', { name: 'Mark Done: Sunrise Yatra' }).click();
    await expect(page.getByRole('status')).toContainText('“Sunrise Yatra” was marked done.');
    await expect(sunriseRow).toContainText('Completed');
    await expect(sunriseRow.getByRole('button', { name: 'Reopen Sunrise Yatra' })).toBeVisible();
    expect(mock.state.completeCalls).toEqual([
      { viharId: 'v-1', completed: true, authorization: `Bearer ${TOKEN}` },
    ]);

    // Reopen manually completed Vihar -> returns to Active and restores Mark Done.
    await sunriseRow.getByRole('button', { name: 'Reopen Sunrise Yatra' }).click();
    await expect(page.getByRole('status')).toContainText('“Sunrise Yatra” was reopened.');
    await expect(sunriseRow).toContainText('Active');
    await expect(sunriseRow.getByRole('button', { name: 'Mark Done: Sunrise Yatra' })).toBeVisible();
    expect(mock.state.completeCalls).toEqual([
      { viharId: 'v-1', completed: true, authorization: `Bearer ${TOKEN}` },
      { viharId: 'v-1', completed: false, authorization: `Bearer ${TOKEN}` },
    ]);
  });

  test('hides Mark Done and Reopen controls for non-admin accounts', async ({ page }) => {
    await mockApi(page, { userId: 'u-seva' });
    await page.goto('/');
    await signIn(page, '9876500001', 'seva-password');

    await expect(viharRow(page, 'Sunrise Yatra')).toBeVisible();
    await expect(page.getByRole('button', { name: /Mark Done/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Reopen/ })).toHaveCount(0);
    // Non-admins can still copy share links.
    await expect(
      viharRow(page, 'Sunrise Yatra').getByRole('button', { name: 'Copy Share Link for Sunrise Yatra' }),
    ).toBeVisible();
  });
});
