/**
 * PAXI shared identity visual: show a public equipped avatar-frame cosmetic
 * wherever a player appears, otherwise preserve their Telegram photo or initials.
 */
import { ItemArtwork } from './ItemArtwork';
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
  cosmetic,
  className = 'h-10 w-10',
  imageClassName = 'rounded-full',
  label,
}: EquippedIdentityAvatarProps) {
  const initials = displayName.trim().slice(0, 2).toUpperCase() || 'P';

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-gold/40 bg-slate-800 text-[10px] font-bold text-gold shadow-[0_7px_18px_rgba(0,0,0,.24)] ${className} ${imageClassName}`}
      aria-label={label ?? `${displayName} avatar`}
    >
      {cosmetic ? (
        <ItemArtwork
          artworkUrl={cosmetic.artworkUrl}
          code={cosmetic.code}
          name={cosmetic.name}
          category={cosmetic.category}
          rarity={cosmetic.rarity}
          className="h-full w-full rounded-[inherit] border-0 bg-transparent shadow-none"
        />
      ) : photoUrl ? (
        <img
          src={photoUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={(event) => { event.currentTarget.style.display = 'none'; }}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
