// Photo, deep-link, and sharing helpers shared across screens, the poster
// sheet, profile/saint photo pickers, and invite actions. Kept in one place
// so permissions, D1 size ceilings, and URL formats stay consistent everywhere.
import { Linking, Share } from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import appLogoAsset from '../../assets/vihar-hub.png';

// The Worker accepts 850 KB of JPEG bytes; base64 is ~4/3 of that. Keeping the
// data URL under 1.05 M characters leaves room for the JSON envelope.
export const MAX_DATA_URL = 1050000;
export const MAX_AVATAR_DATA_URL = 480000;
export const MAX_SAINT_PHOTO_DATA_URL = 750000;

const DEFAULT_API_BASE = 'https://vihar-hub-api.vihar-hub.workers.dev';
const POSTER_PREFIX = 'vihar-hub-';
const GROUP_PHOTO_PREFIX = 'vihar-group-';
const IMAGE_EXT_RE = /\.(?:png|jpe?g)$/i;

let prunedGroupPhotoLegacy = false;
let appLogoDataUrlCache = null;
let appLogoDataUrlPromise = null;

const cacheRoot = () => FileSystem.cacheDirectory || FileSystem.documentDirectory;

async function cachePath(name) {
  const root = cacheRoot();
  if (!root) throw new Error('This device has no free storage for the image.');
  return root + name;
}

function sanitizeSegment(value, fallback) {
  const clean = String(value || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

export async function deleteTempFile(uri) {
  if (!uri || typeof FileSystem.deleteAsync !== 'function') return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch { /* best-effort temp file cleanup */ }
}

async function pruneStaleTempFiles(prefix, keepName) {
  const root = cacheRoot();
  if (!root || typeof FileSystem.readDirectoryAsync !== 'function') return;
  try {
    const entries = await FileSystem.readDirectoryAsync(root);
    const stale = entries.filter(
      entry => entry !== keepName && entry.startsWith(prefix) && IMAGE_EXT_RE.test(entry),
    );
    if (stale.length > 0) {
      await Promise.all(stale.map(entry => deleteTempFile(root + entry)));
    }
  } catch { /* best-effort cache cleanup */ }
}

// Ask for a photo and hand back a JPEG data URL that already fits the server
// limit. Tries progressively smaller exports before giving up, deleting each
// intermediate ImageManipulator temp file immediately after reading base64.
export async function pickPhotoDataUrl() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { error: 'permission' };
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset?.uri) return { canceled: true };
  for (const [width, compress] of [[1280, 0.82], [960, 0.72], [720, 0.62], [600, 0.55]]) {
    const actions = asset.width && asset.width > width ? [{ resize: { width } }] : [];
    const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
      compress, format: ImageManipulator.SaveFormat.JPEG, base64: true,
    });
    const base64 = result?.base64;
    if (result?.uri && result.uri !== asset.uri) {
      await deleteTempFile(result.uri);
    }
    if (!base64) continue;
    const dataUrl = 'data:image/jpeg;base64,' + base64;
    if (dataUrl.length <= MAX_DATA_URL) return { dataUrl };
  }
  return { error: 'too-large' };
}

async function pickSquareImageDataUrl(steps, maxDataUrl) {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { error: 'permission' };
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset?.uri) return { cancelled: true, canceled: true };

    const width = Number(asset.width) || 0;
    const height = Number(asset.height) || 0;
    const squareCrop = width > 0 && height > 0 && width !== height
      ? (() => {
          const side = Math.min(width, height);
          return {
            crop: {
              originX: Math.floor((width - side) / 2),
              originY: Math.floor((height - side) / 2),
              width: side,
              height: side,
            },
          };
        })()
      : null;
    const baseSide = width > 0 && height > 0 ? Math.min(width, height) : width || height;

    for (const [size, compress] of steps) {
      const actions = [];
      if (squareCrop) actions.push(squareCrop);
      if (!baseSide || baseSide > size) {
        actions.push(baseSide ? { resize: { width: size, height: size } } : { resize: { width: size } });
      }
      const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
        compress,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      const base64 = result?.base64;
      if (result?.uri && result.uri !== asset.uri) {
        await deleteTempFile(result.uri);
      }
      if (!base64) continue;
      const dataUrl = 'data:image/jpeg;base64,' + base64;
      if (dataUrl.length <= maxDataUrl) return { dataUrl };
    }
    return { error: 'too-large' };
  } catch {
    return { error: 'failed' };
  }
}

// Pick a square avatar photo compressed under the 512 KB D1 avatar ceiling.
export function pickAvatarDataUrl() {
  return pickSquareImageDataUrl(
    [[480, 0.82], [360, 0.72], [256, 0.65]],
    MAX_AVATAR_DATA_URL,
  );
}

// Pick a square/portrait saint profile photo compressed under the D1 ceiling.
export function pickSaintPhotoDataUrl() {
  return pickSquareImageDataUrl(
    [[640, 0.82], [480, 0.72], [360, 0.65]],
    MAX_SAINT_PHOTO_DATA_URL,
  );
}

// Module-cached async loader returning the Vihar Hub PNG icon as a data URL
// for embedding inside generated posters and story cards.
export async function getAppLogoDataUrl() {
  if (appLogoDataUrlCache) return appLogoDataUrlCache;
  if (appLogoDataUrlPromise) return appLogoDataUrlPromise;
  appLogoDataUrlPromise = (async () => {
    try {
      const asset = Asset.fromModule(appLogoAsset);
      if (!asset.localUri) {
        await asset.downloadAsync();
      }
      const localUri = asset.localUri || asset.uri;
      if (!localUri) return null;
      const base64 = await FileSystem.readAsStringAsync(localUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (!base64) return null;
      const dataUrl = 'data:image/png;base64,' + base64;
      appLogoDataUrlCache = dataUrl;
      return dataUrl;
    } catch {
      return null;
    } finally {
      appLogoDataUrlPromise = null;
    }
  })();
  return appLogoDataUrlPromise;
}

// Build a canonical shareable HTTPS App Link for a Vihar.
export function buildViharShareUrl(viharId, apiBase = DEFAULT_API_BASE) {
  const id = String(viharId ?? '').trim();
  if (!id) return '';
  const base = String(apiBase || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  return `${base}/v/${encodeURIComponent(id)}`;
}

// Extract a decoded Vihar ID from custom-scheme deep links
// (`jainviharseva://vihar/<id>` or `jainviharseva://v/<id>`) or HTTPS links
// (`https://<any-host>/v/<id>`), stripping query strings, fragments, and
// trailing slashes.
export function parseViharIdFromUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const clean = trimmed.split(/[?#]/)[0].replace(/\/+$/, '');

  let rawId = null;
  const customMatch = clean.match(/^jainviharseva:\/\/+(?:vihar|v)\/([^/]+)$/i);
  if (customMatch) {
    rawId = customMatch[1];
  } else {
    const webMatch = clean.match(/^https?:\/\/[^/]+\/v\/([^/]+)$/i);
    if (webMatch) {
      rawId = webMatch[1];
    }
  }
  if (!rawId) return null;
  try {
    const decoded = decodeURIComponent(rawId).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function normalizeIndianDigits(mobile) {
  const digits = String(mobile ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.length === 10 ? digits : '';
}

export async function openWhatsAppText(text) {
  const body = String(text ?? '').trim();
  if (!body) return { ok: false, error: 'empty' };
  try {
    await Linking.openURL('https://wa.me/?text=' + encodeURIComponent(body));
    return { ok: true };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

export async function openWhatsAppChat(mobile, text) {
  const digits = normalizeIndianDigits(mobile);
  if (!digits) return { ok: false, error: 'invalid' };
  const query = text ? '?text=' + encodeURIComponent(String(text)) : '';
  try {
    await Linking.openURL('https://wa.me/91' + digits + query);
    return { ok: true };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

export async function callMobile(mobile) {
  const digits = normalizeIndianDigits(mobile);
  if (!digits) return { ok: false, error: 'invalid' };
  try {
    await Linking.openURL('tel:+91' + digits);
    return { ok: true };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

export async function shareViharInvite({ vihar, sanghName, url, message } = {}) {
  const title = String(vihar?.title || sanghName || 'Vihar Hub').trim();
  const shareUrl = url ? String(url).trim() : '';
  let shareMessage = typeof message === 'string' ? message.trim() : '';
  if (!shareMessage) {
    const route = vihar?.startCity && vihar?.destination
      ? `${vihar.startCity} to ${vihar.destination}`
      : '';
    const dates = vihar?.startDate
      ? (vihar.endDate && vihar.endDate !== vihar.startDate
          ? `${vihar.startDate} to ${vihar.endDate}`
          : vihar.startDate)
      : '';
    const details = [route, dates].filter(Boolean).join(', ');
    shareMessage = [
      'Jai Jinendra!',
      vihar?.title ? `Join ${vihar.title}` : 'Join this Vihar on Vihar Hub',
      details && `(${details})`,
      sanghName && `— ${sanghName}`,
      shareUrl,
    ].filter(Boolean).join(' ');
  }
  try {
    const payload = shareUrl
      ? { title, message: shareMessage, url: shareUrl }
      : { title, message: shareMessage };
    const result = await Share.share(payload, { dialogTitle: title });
    return {
      ok: result?.action !== Share.dismissedAction,
      dismissed: result?.action === Share.dismissedAction,
      action: result?.action,
    };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

// Reuse a single deterministic temp path per extension so repeated saves/shares
// overwrite in place instead of growing cacheDirectory unboundedly, while
// sweeping any legacy timestamped or alternate-extension poster temp files.
export async function writeBase64Image(base64, extension = 'png') {
  const safeExt = String(extension || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const fileName = POSTER_PREFIX + 'poster.' + safeExt;
  const uri = await cachePath(fileName);
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  await pruneStaleTempFiles(POSTER_PREFIX, fileName);
  return uri;
}

export async function saveImageToGallery(uri) {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) return { error: 'permission' };
  await MediaLibrary.saveToLibraryAsync(uri);
  return { ok: true };
}

export async function shareImage(uri, mimeType, dialogTitle) {
  if (!(await Sharing.isAvailableAsync())) return { error: 'unavailable' };
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: mimeType === 'image/png' ? 'public.png' : 'public.jpeg' });
  return { ok: true };
}

// Download a Vihar Hub photo (it needs the session token in the headers) and
// keep it in the gallery, always cleaning up the temporary cache copy.
export async function downloadPhotoToGallery(source, name) {
  const safeName = sanitizeSegment(name, 'vihar-group-photo');
  const target = await cachePath(safeName + '.jpg');
  let downloadedUri = target;
  try {
    const { uri, status } = await FileSystem.downloadAsync(source.uri, target, { headers: source.headers });
    if (uri) downloadedUri = uri;
    if (!uri || (typeof status === 'number' && status >= 400)) throw new Error('download failed');
    const saved = await saveImageToGallery(uri);
    if (saved.error === 'permission') throw Object.assign(new Error('permission'), { code: 'permission' });
    return { uri };
  } finally {
    await deleteTempFile(downloadedUri);
    if (downloadedUri !== target) await deleteTempFile(target);
    if (!prunedGroupPhotoLegacy) {
      prunedGroupPhotoLegacy = true;
      await pruneStaleTempFiles(GROUP_PHOTO_PREFIX, '');
    }
  }
}