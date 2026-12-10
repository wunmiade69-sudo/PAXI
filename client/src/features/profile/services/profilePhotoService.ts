import { supabase } from '@lib/supabase/supabaseClient';

const BUCKET = 'paxi-profile-photos';
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const OUTPUT_SIZE = 512;

function assertImage(file: File): void {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WEBP image.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Your image is too large. Choose one under 8 MB.');
  }
}

async function prepareProfileImage(file: File): Promise<Blob> {
  let image: CanvasImageSource;
  let sourceWidth: number;
  let sourceHeight: number;
  let cleanup = () => undefined;

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    image = bitmap;
    sourceWidth = bitmap.width;
    sourceHeight = bitmap.height;
    cleanup = () => bitmap.close();
  } else {
    // Telegram WebViews without createImageBitmap can still crop photos safely.
    const objectUrl = URL.createObjectURL(file);
    const element = new Image();
    try {
      await new Promise<void>((resolve, reject) => {
        element.onload = () => resolve();
        element.onerror = () => reject(new Error('This image could not be opened. Try another photo.'));
        element.src = objectUrl;
      });
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
    image = element;
    sourceWidth = element.naturalWidth;
    sourceHeight = element.naturalHeight;
    cleanup = () => URL.revokeObjectURL(objectUrl);
  }

  try {
    if (!sourceWidth || !sourceHeight) throw new Error('This image could not be prepared. Try another photo.');
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This image could not be prepared. Try another photo.');

    const cropSize = Math.min(sourceWidth, sourceHeight);
    const sourceX = Math.max(0, (sourceWidth - cropSize) / 2);
    const sourceY = Math.max(0, (sourceHeight - cropSize) / 2);
    context.drawImage(image, sourceX, sourceY, cropSize, cropSize, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (!blob) throw new Error('This image could not be prepared. Try another photo.');
    if (blob.size > 2 * 1024 * 1024) throw new Error('The prepared photo is still too large. Choose a smaller image.');
    return blob;
  } finally {
    cleanup();
  }
}

export async function getMyProfilePhoto(ownerId: string): Promise<string | null> {
  if (!ownerId || ownerId === 'dev-user') return null;
  const { data, error } = await supabase
    .from('user_profile_photos')
    .select('storage_path')
    .eq('user_id', ownerId)
    .maybeSingle();
  if (error) throw new Error('Your profile photo could not be loaded.');
  if (!data?.storage_path) return null;
  const { data: signed, error: signedError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(data.storage_path, 60 * 60);
  if (signedError || !signed?.signedUrl) throw new Error('Your profile photo could not be opened.');
  return signed.signedUrl;
}

export async function uploadMyProfilePhoto(ownerId: string, file: File): Promise<string> {
  if (!ownerId || ownerId === 'dev-user') throw new Error('Sign in to add a profile photo.');
  assertImage(file);

  const [{ data: authData, error: authError }, imageBlob, oldResult] = await Promise.all([
    supabase.auth.getUser(),
    prepareProfileImage(file),
    supabase.from('user_profile_photos').select('storage_path').eq('user_id', ownerId).maybeSingle(),
  ]);
  if (authError || !authData.user) throw new Error('Your session has expired. Reopen PAXI and try again.');
  if (oldResult.error) throw new Error('Your current profile photo could not be checked. Please try again.');

  const path = `${authData.user.id}/${crypto.randomUUID()}.webp`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, imageBlob, {
    contentType: 'image/webp',
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw new Error('Your photo could not be uploaded. Please try again.');

  const { data: signed, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  if (signedError || !signed?.signedUrl) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error('Your photo was uploaded but could not be opened. Please try again.');
  }

  const { error: saveError } = await supabase.from('user_profile_photos').upsert({
    user_id: ownerId,
    storage_path: path,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });

  if (saveError) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error('Your photo was uploaded but could not be saved to your profile. Please try again.');
  }

  const previousPath = oldResult.data?.storage_path;
  if (previousPath && previousPath !== path) {
    // The new profile photo is already saved. Failure to remove the old
    // image must not turn a successful profile update into a failed upload.
    await supabase.storage.from(BUCKET).remove([previousPath]).catch(() => undefined);
  }
  return signed.signedUrl;
}

export async function removeMyProfilePhoto(ownerId: string): Promise<void> {
  if (!ownerId || ownerId === 'dev-user') return;
  const { data, error: readError } = await supabase
    .from('user_profile_photos')
    .select('storage_path')
    .eq('user_id', ownerId)
    .maybeSingle();
  if (readError) throw new Error('Your profile photo could not be checked.');
  if (!data?.storage_path) return;

  const { error } = await supabase.from('user_profile_photos').delete().eq('user_id', ownerId);
  if (error) throw new Error('Your profile photo could not be removed.');
  await supabase.storage.from(BUCKET).remove([data.storage_path]).catch(() => undefined);
}
