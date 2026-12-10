/** PAXI identity: prefer the profile/Telegram photo, then a dependable initials fallback. */
import { useEffect, useState } from 'react';
import type { EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';

interface EquippedIdentityAvatarProps {
  displayName: string;
  photoUrl?: string | null;
  cosmetic?: EquippedAvatarCosmetic | null;
  className?: string;
  imageClassName?: string;
  label?: string;
}

export function EquippedIdentityAvatar({
  displayName,
  photoUrl,
  className = 'h-10 w-10',
  imageClassName = 'rounded-full',
  label,
}: EquippedIdentityAvatarProps) {
  const initials = displayName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'P';
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [photoUrl]);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-gold/40 bg-slate-800 text-[10px] font-bold text-gold shadow-[0_7px_18px_rgba(0,0,0,.24)] ${className} ${imageClassName}`}
      aria-label={label ?? `${displayName} avatar`}
    >
      {photoUrl && !imageFailed ? (
        <img
          src={photoUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
