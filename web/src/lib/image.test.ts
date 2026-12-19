import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_DATA_URL, preparePhotoDataUrl } from './image';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('preparePhotoDataUrl', () => {
  it('rejects non-image MIME types with a clear message', async () => {
    const file = new Blob(['hello'], { type: 'text/plain' });

    await expect(preparePhotoDataUrl(file)).rejects.toThrow('Choose a JPEG, PNG or WebP photo.');
  });

  it('falls back to a data URL for valid JPEG/PNG/WebP blobs when canvas is unavailable', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const file = new Blob([bytes], { type: 'image/png' });

    const dataUrl = await preparePhotoDataUrl(file);

    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(dataUrl.length).toBeLessThanOrEqual(MAX_DATA_URL);
  });

  it('rejects oversized blobs when canvas is unavailable', async () => {
    const oversized = new Uint8Array(MAX_DATA_URL);
    const file = new Blob([oversized], { type: 'image/jpeg' });

    await expect(preparePhotoDataUrl(file)).rejects.toThrow('That photo is too large. Try a smaller one.');
  });

  it('downscales progressively via canvas without upscaling smaller images', async () => {
    const drawnSizes: Array<{ width: number; height: number; quality: number }> = [];
    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const close = vi.fn();

    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect, drawImage }),
      toDataURL: (_mime: string, quality: number) => {
        drawnSizes.push({ width: fakeCanvas.width, height: fakeCanvas.height, quality });
        if (fakeCanvas.width > 960) {
          return 'data:image/jpeg;base64,' + 'A'.repeat(MAX_DATA_URL + 10);
        }
        return 'data:image/jpeg;base64,' + 'B'.repeat(2048);
      },
    };

    vi.stubGlobal('document', { createElement: () => fakeCanvas });
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 2000, height: 1000, close })),
    );

    const dataUrl = await preparePhotoDataUrl(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));

    expect(dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(drawnSizes).toEqual([
      { width: 1280, height: 640, quality: 0.82 },
      { width: 960, height: 480, quality: 0.72 },
    ]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('does not upscale images narrower than the target step width', async () => {
    const drawnSizes: Array<{ width: number; height: number }> = [];
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }),
      toDataURL: () => {
        drawnSizes.push({ width: fakeCanvas.width, height: fakeCanvas.height });
        return 'data:image/jpeg;base64,AAAA';
      },
    };

    vi.stubGlobal('document', { createElement: () => fakeCanvas });
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 400, height: 300, close: vi.fn() })),
    );

    await preparePhotoDataUrl(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));

    expect(drawnSizes).toEqual([{ width: 400, height: 300 }]);
  });
});
