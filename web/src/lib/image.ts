// Keep base64 data URLs under ~1.05M characters so decoded image bytes stay
// comfortably below the Worker's 850 KB D1 storage ceiling.
export const MAX_DATA_URL = 1_050_000;

const STEPS: ReadonlyArray<readonly [width: number, quality: number]> = [
  [1280, 0.82],
  [960, 0.72],
  [720, 0.62],
  [600, 0.55],
];

const SUPPORTED_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,/i;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read the selected photo.'));
      };
      reader.onerror = () => reject(new Error('Could not read the selected photo.'));
      reader.readAsDataURL(blob);
    });
  }

  const buffer = await blob.arrayBuffer();
  const mime = blob.type || 'application/octet-stream';
  return `data:${mime};base64,${bytesToBase64(new Uint8Array(buffer))}`;
}

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall through to HTMLImageElement decoding when createImageBitmap fails or is stubbed.
    }
  }

  if (typeof Image === 'undefined') {
    throw new Error('IMAGE_DECODE_UNAVAILABLE');
  }

  const dataUrl = await blobToDataUrl(blob);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Choose a JPEG, PNG or WebP photo.'));
    img.src = dataUrl;
  });

  return {
    source: image,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    cleanup: () => {},
  };
}

function getCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function' || typeof canvas.toDataURL !== 'function') {
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

export async function preparePhotoDataUrl(file: Blob): Promise<string> {
  if (!/^image\//i.test(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP photo.');
  }

  const surface = getCanvas();
  if (!surface) {
    const raw = await blobToDataUrl(file);
    if (!SUPPORTED_DATA_URL.test(raw)) {
      throw new Error('Choose a JPEG, PNG or WebP photo.');
    }
    if (raw.length > MAX_DATA_URL) {
      throw new Error('That photo is too large. Try a smaller one.');
    }
    return raw;
  }

  let decoded: DecodedImage;
  try {
    decoded = await decodeImage(file);
  } catch (error) {
    if (error instanceof Error && error.message === 'IMAGE_DECODE_UNAVAILABLE') {
      const raw = await blobToDataUrl(file);
      if (!SUPPORTED_DATA_URL.test(raw)) {
        throw new Error('Choose a JPEG, PNG or WebP photo.');
      }
      if (raw.length > MAX_DATA_URL) {
        throw new Error('That photo is too large. Try a smaller one.');
      }
      return raw;
    }
    throw new Error('Choose a JPEG, PNG or WebP photo.');
  }

  try {
    const { source, width: srcWidth, height: srcHeight } = decoded;
    if (!srcWidth || !srcHeight) {
      throw new Error('Choose a JPEG, PNG or WebP photo.');
    }

    const { canvas, ctx } = surface;
    let producedAny = false;

    for (const [maxWidth, quality] of STEPS) {
      const targetWidth = Math.min(srcWidth, maxWidth);
      const targetHeight = Math.max(1, Math.round((srcHeight * targetWidth) / srcWidth));
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (!dataUrl.startsWith('data:image/jpeg;base64,')) continue;
      producedAny = true;
      if (dataUrl.length <= MAX_DATA_URL) return dataUrl;
    }

    if (!producedAny) {
      const raw = await blobToDataUrl(file);
      if (!SUPPORTED_DATA_URL.test(raw)) {
        throw new Error('Choose a JPEG, PNG or WebP photo.');
      }
      if (raw.length <= MAX_DATA_URL) return raw;
    }

    throw new Error('That photo is too large. Try a smaller one.');
  } finally {
    decoded.cleanup();
  }
}
