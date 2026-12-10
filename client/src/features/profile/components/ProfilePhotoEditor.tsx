import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, ImagePlus, LoaderCircle, RotateCcw } from 'lucide-react';
import { getMyProfilePhoto, removeMyProfilePhoto, uploadMyProfilePhoto } from '../services/profilePhotoService';

export function ProfilePhotoEditor({ ownerId, displayName, telegramPhotoUrl }: {
  ownerId: string;
  displayName: string;
  telegramPhotoUrl?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failedImage, setFailedImage] = useState(false);
  const queryKey = ['profile-photo', ownerId] as const;
  const { data: customPhotoUrl } = useQuery({
    queryKey,
    queryFn: () => getMyProfilePhoto(ownerId),
    enabled: Boolean(ownerId && ownerId !== 'dev-user'),
    staleTime: 30 * 60_000,
    refetchInterval: 45 * 60_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
  const photoUrl = customPhotoUrl || telegramPhotoUrl || null;
  const initials = displayName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'P';

  useEffect(() => { setFailedImage(false); }, [photoUrl]);

  const onChoose = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const url = await uploadMyProfilePhoto(ownerId, file);
      queryClient.setQueryData(queryKey, url);
      window.dispatchEvent(new Event('paxi:profile-photo-updated'));
      setMessage('Profile photo updated.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your photo could not be saved.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const useTelegramPhoto = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await removeMyProfilePhoto(ownerId);
      queryClient.setQueryData(queryKey, null);
      window.dispatchEvent(new Event('paxi:profile-photo-updated'));
      setMessage('Using your Telegram photo again.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your photo could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-gold/35 bg-gold/15 shadow-lg">
        {photoUrl && !failedImage ? (
          <img src={photoUrl} alt={`${displayName} profile`} className="h-full w-full object-cover" onError={() => setFailedImage(true)} />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-xl font-bold text-gold">{initials}</span>
        )}
        <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-tl-lg bg-ink/90 text-gold"><Camera size={12} /></span>
      </div>
      <div className="min-w-0 space-y-1">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label="Choose a profile photo"
          disabled={busy}
          onChange={(event) => void onChoose(event.currentTarget.files?.[0])}
        />
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-gold px-3 py-2 text-xs font-semibold text-ink disabled:opacity-60">
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ImagePlus size={14} />}
          {busy ? 'Saving photo…' : customPhotoUrl ? 'Change photo' : 'Add profile photo'}
        </button>
        {customPhotoUrl && <button type="button" disabled={busy} onClick={() => void useTelegramPhoto()} className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-semibold text-mist hover:text-paper disabled:opacity-50"><RotateCcw size={12} />Use Telegram photo</button>}
        <p className="text-[10px] leading-4 text-mist">Your Telegram photo is used by default. Uploaded photos are stored privately. JPG, PNG or WEBP.</p>
        {message && <p className="text-[10px] leading-4 text-success" role="status">{message}</p>}
      </div>
    </div>
  );
}
