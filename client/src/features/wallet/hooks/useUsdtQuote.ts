import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getUsdtQuote, isFreshUsdtQuote } from '../services/usdtQuoteService';

export function useUsdtQuote() {
  const [now, setNow] = useState(Date.now);
  const query = useQuery({
    queryKey: ['public-market', 'USDT-USD', 'market-feed'],
    queryFn: ({ signal }) => getUsdtQuote(signal),
    staleTime: 60_000,
    gcTime: 120_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 5_000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return { quote: !query.isError && query.data && isFreshUsdtQuote(query.data, Math.max(now, Date.now())) ? query.data : null, loading: query.isPending };
}
