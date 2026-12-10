// PAXI Admin Design: curated campaign cards keep the existing dark-gold control-room language and never invent partner offers.
import { useEffect, useState, type JSX } from 'react';
import { Button, Card, CardContent, Input, SkeletonLoader } from '@/shared/components/ui';
import { GlobalSettingsService } from '../../services/globalSettingsService';
import { useAdminStore } from '@stores/adminStore';

const CTA_PATHS = ['/marketplace', '/boosters', '/inventory', '/lucky-draw', '/vip', '/events'] as const;
type CtaPath = typeof CTA_PATHS[number];
interface PromotionDraft { active: boolean; title: string; body: string; imageUrl: string; altText: string; ctaLabel: string; ctaPath: CtaPath; }
const defaultDraft: PromotionDraft = { active: false, title: '', body: '', imageUrl: '', altText: '', ctaLabel: 'Explore', ctaPath: '/marketplace' };

function PromotionEditor({ canEdit }: { canEdit: boolean }): JSX.Element {
  const [draft, setDraft] = useState<PromotionDraft>(defaultDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => { let active = true; GlobalSettingsService.getSetting('home_promotion_banner').then((setting) => { if (!active) return; const value = setting?.value ?? {}; setDraft({ active: value.active === true, title: typeof value.title === 'string' ? value.title : '', body: typeof value.body === 'string' ? value.body : '', imageUrl: typeof value.imageUrl === 'string' ? value.imageUrl : '', altText: typeof value.altText === 'string' ? value.altText : '', ctaLabel: typeof value.ctaLabel === 'string' ? value.ctaLabel : 'Explore', ctaPath: CTA_PATHS.includes(value.ctaPath as CtaPath) ? value.ctaPath as CtaPath : '/marketplace' }); setLoading(false); }); return () => { active = false; }; }, []);
  const set = <K extends keyof PromotionDraft>(key: K, value: PromotionDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (!canEdit) return;
    setMessage(null);
    const title = draft.title.trim(); const body = draft.body.trim(); const altText = draft.altText.trim(); const ctaLabel = draft.ctaLabel.trim(); const imageUrl = draft.imageUrl.trim();
    if (!title || title.length > 80 || !body || body.length > 220 || !altText || altText.length > 140 || !ctaLabel || ctaLabel.length > 32) { setMessage({ type: 'error', text: 'Complete each campaign field using the published character limits.' }); return; }
    if (!imageUrl.startsWith('/manus-storage/')) { setMessage({ type: 'error', text: 'Use an approved /manus-storage image URL. Campaign media is not uploaded through this form.' }); return; }
    setSaving(true);
    const saved = await GlobalSettingsService.updateSetting('home_promotion_banner', { active: draft.active, title, body, imageUrl, altText, ctaLabel, ctaPath: draft.ctaPath }, 'Managed Home promotion banner. Displayed only when active with valid approved campaign content.');
    setSaving(false);
    setMessage(saved ? { type: 'success', text: draft.active ? 'Promotion saved and active.' : 'Promotion saved as inactive.' } : { type: 'error', text: GlobalSettingsService.getLastError() || 'Promotion could not be saved.' });
  };
  if (loading) return <SkeletonLoader variant="card" height="h-80" />;
  return <Card variant="default" padding="md"><CardContent className="space-y-4"><div><p className="text-sm font-semibold text-paper">Home promotion banner</p><p className="mt-1 text-xs leading-relaxed text-mist">Use this only for an approved PAXI item or collaboration. The banner remains hidden until every required field is configured and it is marked active.</p></div>{message && <p role="status" className={`rounded-lg px-3 py-2 text-xs ${message.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>{message.text}</p>}<div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs text-mist sm:col-span-2"><span>Campaign title</span><Input value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={80} placeholder="New PAXI item drop" /></label><label className="space-y-1 text-xs text-mist sm:col-span-2"><span>Campaign message</span><textarea value={draft.body} onChange={(e) => set('body', e.target.value)} maxLength={220} rows={3} className="w-full rounded-lg border border-paper/15 bg-ink px-3 py-2 text-sm text-paper placeholder:text-mist/70 focus:border-gold/60 focus:outline-none" placeholder="Describe the real campaign clearly." /></label><label className="space-y-1 text-xs text-mist sm:col-span-2"><span>Approved image URL</span><Input value={draft.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="/manus-storage/…" /></label><label className="space-y-1 text-xs text-mist"><span>Image alt text</span><Input value={draft.altText} onChange={(e) => set('altText', e.target.value)} maxLength={140} placeholder="Describe the campaign image" /></label><label className="space-y-1 text-xs text-mist"><span>CTA label</span><Input value={draft.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} maxLength={32} placeholder="Explore" /></label><label className="space-y-1 text-xs text-mist"><span>CTA destination</span><select value={draft.ctaPath} onChange={(e) => set('ctaPath', e.target.value as CtaPath)} className="h-10 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper focus:border-gold/60 focus:outline-none">{CTA_PATHS.map((path) => <option key={path} value={path}>{path}</option>)}</select></label></div><div className="flex items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs text-paper"><input type="checkbox" checked={draft.active} onChange={(e) => set('active', e.target.checked)} /> Display this approved campaign</label><Button variant="primary" size="sm" isLoading={saving} onClick={save}>Save promotion</Button></div></CardContent></Card>;
}

export default function PromotionsSection(): JSX.Element {
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  return <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
    {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
    <PromotionEditor canEdit={canEdit} />
  </fieldset>;
}
