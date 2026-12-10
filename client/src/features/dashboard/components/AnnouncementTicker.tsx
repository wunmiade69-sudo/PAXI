/* PAXI Telegram-native dark console: compact blue route/session cue with gold ledger emphasis; preserve existing dashboard surfaces and spacing. */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/supabaseClient';

interface AnnouncementTickerValue {
  text?: unknown;
  active?: unknown;
}

export function AnnouncementTicker() {
  const [ticker, setTicker] = useState<{ text: string; active: boolean } | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadTicker = async () => {
      const { data, error } = await supabase
        .from('global_config')
        .select('value')
        .eq('key', 'announcement_ticker')
        .maybeSingle();

      if (error || !data || !isMounted) return;

      const value = (data.value ?? {}) as AnnouncementTickerValue;
      const text = typeof value.text === 'string' ? value.text.trim() : '';
      const active = value.active !== false;

      setTicker(text ? { text, active } : null);
    };

    void loadTicker();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!ticker?.active) return null;

  return (
    <div
      className="mb-4 flex items-center gap-3 rounded-xl border border-violet/25 bg-surface/80 px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
      role="status"
      aria-live="polite"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-gold/10 text-sm text-gold" aria-hidden="true">
        !
      </span>
      <p className="min-w-0 flex-1 text-sm font-medium leading-5 text-paper">{ticker.text}</p>
    </div>
  );
}
