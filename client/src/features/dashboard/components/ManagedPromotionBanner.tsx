// PAXI Dashboard Design: an optional, editorial campaign surface that renders only server-configured, verifiable PAXI content.
import { useEffect, useState, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@lib/supabase/supabaseClient';

const CTA_PATHS = new Set(['/marketplace', '/boosters', '/inventory', '/lucky-draw', '/vip', '/events']);
interface Promotion { title: string; body: string; imageUrl: string; altText: string; ctaLabel: string; ctaPath: string; }
function parsePromotion(value: unknown): Promotion | null { const v = value as Record<string, unknown>; if (!v || v.active !== true || typeof v.title !== 'string' || typeof v.body !== 'string' || typeof v.imageUrl !== 'string' || typeof v.altText !== 'string' || typeof v.ctaLabel !== 'string' || typeof v.ctaPath !== 'string') return null; const output = { title: v.title.trim(), body: v.body.trim(), imageUrl: v.imageUrl.trim(), altText: v.altText.trim(), ctaLabel: v.ctaLabel.trim(), ctaPath: v.ctaPath }; if (!output.title || !output.body || !output.altText || !output.ctaLabel || !output.imageUrl.startsWith('/manus-storage/') || !CTA_PATHS.has(output.ctaPath)) return null; return output; }

export function ManagedPromotionBanner(): JSX.Element | null {
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const navigate = useNavigate();
  useEffect(() => { let mounted = true; Promise.resolve(supabase.from('global_config').select('value').eq('key', 'home_promotion_banner').maybeSingle()).then(({ data }) => { if (mounted) setPromotion(parsePromotion(data?.value)); }).catch(() => { if (mounted) setPromotion(null); }); return () => { mounted = false; }; }, []);
  if (!promotion) return null;
  return <section className="mb-5 overflow-hidden rounded-2xl border border-gold/25 bg-surface shadow-[0_16px_36px_rgba(0,0,0,0.24)]"><div className="grid min-h-40 grid-cols-[1fr_120px]"><div className="p-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold">PAXI featured</p><h2 className="mt-1 text-lg font-bold leading-tight text-paper">{promotion.title}</h2><p className="mt-2 text-xs leading-relaxed text-mist">{promotion.body}</p><button type="button" onClick={() => navigate(promotion.ctaPath)} className="mt-3 rounded-lg bg-gold px-3 py-2 text-xs font-bold text-ink transition-transform active:scale-[0.97]">{promotion.ctaLabel}</button></div><img src={promotion.imageUrl} alt={promotion.altText} className="h-full min-h-40 w-full object-cover" loading="lazy" /></div></section>;
}
