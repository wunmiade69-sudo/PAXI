import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import { getFeaturedBoosters, boosterEffectLabel, type Booster } from '../services/boosterService';

export const BoosterPromoBanner: React.FC = () => {
  const navigate = useNavigate();
  const [boosters, setBoosters] = useState<Booster[]>([]);
  const [index] = useState(0);

  useEffect(() => {
    let isMounted = true;
    getFeaturedBoosters()
      .then((data) => isMounted && setBoosters(data))
      .catch((err) => console.error('Failed to load featured boosters', err));
    return () => {
      isMounted = false;
    };
  }, []);

  if (boosters.length === 0) return null;

  const booster = boosters[index % boosters.length];
  if (!booster) return null;

  return (
    <button
      type="button"
      onClick={() => {
        haptics.selection();
        navigate('/boosters');
      }}
      className="mb-6 block w-full overflow-hidden rounded-2xl border border-violet/30 bg-gradient-to-r from-violet/20 via-violet/10 to-transparent text-left"
    >
      <div className="flex items-center gap-4 p-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-ink/60 ring-1 ring-violet/20">
          {booster.imageUrl ? (
            <img src={booster.imageUrl} alt={booster.name} className="h-full w-full object-cover" />
          ) : (
            <span className="text-3xl">🚀</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-violet">🔥 Promo</p>
          <p className="truncate font-bold text-paper">{booster.name}</p>
          <p className="truncate text-xs text-mist">{boosterEffectLabel(booster.effectType)}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold text-gold">
            {booster.priceCurrency === 'usdt' ? '$' : ''}
            {booster.priceAmount}
            {booster.priceCurrency !== 'usdt' ? ` ${booster.priceCurrency}` : ''}
          </p>
          <p className="text-[11px] text-mist">Get Boost →</p>
        </div>
      </div>
      {boosters.length > 1 && (
        <div className="flex justify-center gap-1 pb-2">
          {boosters.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 w-1.5 rounded-full ${i === index % boosters.length ? 'bg-violet' : 'bg-violet/30'}`}
            />
          ))}
        </div>
      )}
    </button>
  );
};

export default BoosterPromoBanner;
