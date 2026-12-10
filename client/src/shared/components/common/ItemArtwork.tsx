/**
 * PAXI dark-gold catalog visual system: optional server-managed artwork sits in
 * a small collectible frame, while the fallback stays clearly decorative and
 * never impersonates an item image.
 */
import { useEffect, useState } from 'react';
import { getSuppliedCosmeticArtwork } from '@/shared/config/suppliedCosmeticArtwork';

const CATEGORY_MARKS: Record<string, string> = {
  cosmetic: '✦',
  ticket: '◈',
  key: '◇',
  mystery_box: '▣',
  badge: '◆',
  material: '▤',
  other: '◌',
};

const getMysteryBoxPalette = (rarity?: string | null, name?: string): { accent: string; shadow: string; label: string } => {
  const source = `${rarity ?? ''} ${name ?? ''}`.toLowerCase();
  if (source.includes('legendary') || source.includes('diamond')) return { accent: '#f4c75b', shadow: '#d77d2d', label: 'Legendary' };
  if (source.includes('epic')) return { accent: '#bd89ff', shadow: '#7547d7', label: 'Epic' };
  if (source.includes('rare')) return { accent: '#58b6ff', shadow: '#2677d6', label: 'Rare' };
  if (source.includes('uncommon') || source.includes('silver')) return { accent: '#89d6cf', shadow: '#2b938a', label: 'Uncommon' };
  return { accent: '#e9b94c', shadow: '#9d6924', label: 'Common' };
};

function MysteryBoxArtwork({ rarity, name }: Pick<ItemArtworkProps, 'rarity' | 'name'>) {
  const palette = getMysteryBoxPalette(rarity, name);

  return (
    <svg viewBox="0 0 96 96" className="h-full w-full p-2.5 drop-shadow-[0_7px_10px_rgba(0,0,0,.35)]" focusable="false">
      <path d="M17 37 48 22l31 15v37L48 89 17 74V37Z" fill="#15172a" stroke={palette.accent} strokeWidth="2" />
      <path d="m17 37 31 16 31-16-31-15-31 15Z" fill="#242642" stroke={palette.accent} strokeWidth="2" strokeLinejoin="round" />
      <path d="M48 53v36" stroke={palette.accent} strokeWidth="2" />
      <path d="M31 45v25l17 9V53L31 45Z" fill={palette.shadow} opacity=".55" />
      <path d="M65 45 48 53v26l17-9V45Z" fill="#111326" opacity=".95" />
      <path d="M48 28v24" stroke="#fff3c2" strokeWidth="3" strokeLinecap="round" />
      <path d="M38 33 48 28l10 5" fill="none" stroke="#fff3c2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="38" y="57" width="20" height="12" rx="2" fill="#0c0e1d" stroke={palette.accent} strokeWidth="1.5" />
      <path d="M48 59.5v7" stroke={palette.accent} strokeWidth="2" strokeLinecap="round" />
      <circle cx="48" cy="63" r="1.8" fill="#fff3c2" />
      <path d="M22 79 48 92l26-13" fill="none" stroke={palette.accent} strokeWidth="1.2" opacity=".5" />
      <text x="48" y="18" textAnchor="middle" fill={palette.accent} fontSize="7" fontWeight="700" letterSpacing="1.2">{palette.label.toUpperCase()}</text>
    </svg>
  );
}

interface ItemArtworkProps {
  artworkUrl?: string | null;
  code?: string | null;
  name: string;
  category: string;
  rarity?: string | null;
  className?: string;
}

export function ItemArtwork({ artworkUrl, code, name, category, rarity, className }: ItemArtworkProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const serverArtworkUrl = typeof artworkUrl === 'string' ? artworkUrl.trim() : '';
  const normalizedUrl = serverArtworkUrl || getSuppliedCosmeticArtwork(code, category) || '';

  useEffect(() => {
    setImageFailed(false);
  }, [normalizedUrl]);

  return (
    <div
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/25 bg-[radial-gradient(circle_at_28%_18%,rgba(240,188,70,.24),transparent_34%),linear-gradient(145deg,rgba(40,35,30,.98),rgba(16,17,21,.98))] shadow-[inset_0_1px_0_rgba(255,255,255,.08),0_8px_22px_rgba(0,0,0,.24)] ${className ?? ''}`}
      aria-hidden="true"
    >
      {normalizedUrl && !imageFailed ? (
        <img
          src={normalizedUrl}
          alt=""
          className="h-full w-full object-cover transition-transform duration-200 motion-safe:group-hover:scale-[1.035]"
          onError={() => setImageFailed(true)}
        />
      ) : category === 'mystery_box' ? (
        <MysteryBoxArtwork rarity={rarity} name={name} />
      ) : (
        <>
          <span className="absolute inset-1 rounded-[10px] border border-gold/15" />
          <span className="relative font-serif text-2xl text-gold drop-shadow-[0_2px_8px_rgba(246,199,89,.45)]">
            {CATEGORY_MARKS[category] ?? CATEGORY_MARKS.other}
          </span>
          {rarity && (
            <span className="absolute bottom-1.5 max-w-[calc(100%-10px)] truncate text-[8px] font-bold uppercase tracking-[0.12em] text-gold/75">
              {rarity}
            </span>
          )}
        </>
      )}
    </div>
  );
}
