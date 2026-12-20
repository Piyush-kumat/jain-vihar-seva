// Photo helpers shared by the group-photo card, the poster sheet and the
// member download button. Kept in one place so permissions and the D1 size
// ceiling are handled the same way everywhere.
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';

// The Worker accepts 850 KB of JPEG bytes; base64 is ~4/3 of that. Keeping the
// data URL under 1.05 M characters leaves room for the JSON envelope.
export const MAX_DATA_URL = 1050000;

const POSTER_PREFIX = 'vihar-hub-';
const GROUP_PHOTO_PREFIX = 'vihar-group-';
const IMAGE_EXT_RE = /\.(?:png|jpe?g)$/i;

let prunedGroupPhotoLegacy = false;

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