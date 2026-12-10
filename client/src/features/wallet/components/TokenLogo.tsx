import React, { useEffect, useState } from 'react';

const PAXI_ADDRESS = '0xc3997657c29fe0bcdea93016be778b8cf8ab3669';

type TokenLogoProps = {
  symbol: string;
  address?: string;
  logoUrl?: string | null;
  size?: number;
  className?: string;
};

export const TokenLogo: React.FC<TokenLogoProps> = ({ symbol, address, logoUrl, size = 36, className = '' }) => {
  const isPaxi = address?.toLowerCase() === PAXI_ADDRESS || symbol.toUpperCase() === 'PAXI';
  const source = isPaxi ? '/images/tokens/paxi.webp' : logoUrl ?? null;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [source]);

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-gradient-to-br from-white/[0.10] to-white/[0.025] text-[10px] font-bold tracking-wide text-white/75 ${className}`}
      style={{ width: size, height: size }}
      aria-label={`${symbol} token logo`}
    >
      <span className={source && !failed ? 'invisible' : ''}>{symbol.slice(0, 4).toUpperCase()}</span>
      {source && !failed && (
        <img
          src={source}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full rounded-full object-cover"
        />
      )}
    </span>
  );
};
