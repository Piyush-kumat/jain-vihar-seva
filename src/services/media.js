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

const cacheRoot = () => FileSystem.cacheDirectory || FileSystem.documentDirectory;

async function cachePath(name) {
  const root = cacheRoot();
  if (!root) throw new Error('This device has no free storage for the image.');
  return root + name;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

// Ask for a photo and hand back a JPEG data URL that already fits the server
// limit. Tries progressively smaller exports before giving up.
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
    if (!result.base64) continue;
    const dataUrl = 'data:image/jpeg;base64,' + result.base64;
    if (dataUrl.length <= MAX_DATA_URL) return { dataUrl };
  }
  return { error: 'too-large' };
}

export async function writeBase64Image(base64, extension = 'png') {
  const uri = await cachePath('vihar-hub-' + stamp() + '.' + extension);
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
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
// keep it in the gallery.
export async function downloadPhotoToGallery(source, name) {
  const target = await cachePath(name + '-' + stamp() + '.jpg');
  const { uri, status } = await FileSystem.downloadAsync(source.uri, target, { headers: source.headers });
  if (!uri || (typeof status === 'number' && status >= 400)) throw new Error('download failed');
  const saved = await saveImageToGallery(uri);
  if (saved.error === 'permission') throw Object.assign(new Error('permission'), { code: 'permission' });
  return { uri };
}