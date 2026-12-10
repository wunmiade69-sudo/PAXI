import { useEffect, useState } from 'react';
/** PAXI dark-gold catalog management: real admin-supplied artwork previews, never mock product images. */
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { ItemArtwork } from '@/shared/components/common/ItemArtwork';
import { useAdminStore } from '@stores/adminStore';
import { listItems, saveItem, type AdminItem, type ItemCategory } from '../../services/itemsAdminService';

const CATEGORY_OPTIONS: { value: ItemCategory; label: string }[] = [
  { value: 'ticket', label: '🎡 Ticket' },
  { value: 'key', label: '🗝️ Key' },
  { value: 'mystery_box', label: '📦 Mystery Box' },
  { value: 'cosmetic', label: '🎨 Cosmetic' },
  { value: 'badge', label: '🏅 Badge' },
  { value: 'material', label: '🧱 Material' },
  { value: 'other', label: '💠 Other' },
];

const COSMETIC_SLOT_OPTIONS = [
  { value: '', label: '—' },
  { value: 'avatar_frame', label: 'Avatar Frame' },
  { value: 'badge_slot', label: 'Badge Slot' },
  { value: 'profile_background', label: 'Profile Background' },
  { value: 'name_color', label: 'Name Color' },
  { value: 'emote', label: 'Emote' },
];

function blankItem(): AdminItem {
  return {
    id: null,
    category: 'ticket',
    code: '',
    name: '',
    description: '',
    rarity: '',
    isTradeable: false,
    isActive: true,
    cosmeticSlot: '',
    artworkUrl: '',
    listingPrice: null,
    listingCurrency: null,
  };
}

export default function InventorySection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('inventory', 'edit'));
  const [items, setItems] = useState<AdminItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminItem>(blankItem());

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setItems(await listItems(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load items');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleSave = async (item: AdminItem) => {
    if (!sessionToken || !canEdit) return;
    if (!item.code.trim() || !item.name.trim()) {
      setError('Code and name are required.');
      return;
    }
    setSavingKey(item.id ?? 'draft');
    setError(null);
    try {
      await saveItem(sessionToken, item);
      await load();
      if (!item.id) setDraft(blankItem());
    } catch (err: any) {
      setError(err.message || 'Failed to save item');
    }
    setSavingKey(null);
  };

  const grouped = items.reduce<Record<string, AdminItem[]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: inventory.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">🎒 Item Catalog</h3>
        <p className="text-sm text-mist">
          Create the tickets, keys, mystery boxes, cosmetics, and badges that spins, boxes, and the
          Marketplace can reference. New items get an inactive $0 listing automatically — set the
          real price from the <strong>Pricing → Marketplace</strong> tab.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Item</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Category" options={CATEGORY_OPTIONS} value={draft.category} onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value as ItemCategory }))} />
            <Input label="Code (unique)" placeholder="spin_ticket_normal" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} />
          </div>
          <Input label="Name" placeholder="Spin Ticket" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
          <Input label="Description" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
          <Input
            label="Artwork URL (optional)"
            placeholder="https://… or /manus-storage/…"
            value={draft.artworkUrl}
            onChange={(e) => setDraft((d) => ({ ...d, artworkUrl: e.target.value }))}
          />
          <p className="-mt-2 text-[11px] text-mist">Use a hosted product image. This is shown only for the item you save; no artwork is invented by PAXI.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Rarity (optional)" placeholder="common / rare / epic" value={draft.rarity} onChange={(e) => setDraft((d) => ({ ...d, rarity: e.target.value }))} />
            {draft.category === 'cosmetic' && (
              <Select label="Cosmetic Slot" options={COSMETIC_SLOT_OPTIONS} value={draft.cosmeticSlot} onChange={(e) => setDraft((d) => ({ ...d, cosmeticSlot: e.target.value as any }))} />
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-paper">
            <input type="checkbox" checked={draft.isTradeable} onChange={(e) => setDraft((d) => ({ ...d, isTradeable: e.target.checked }))} />
            Tradeable between users
          </label>
          <Button variant="primary" fullWidth isLoading={savingKey === 'draft'} onClick={() => handleSave(draft)}>
            💾 Create Item
          </Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading catalog…</p>
      ) : (
        Object.entries(grouped).map(([category, categoryItems]) => (
          <div key={category}>
            <h4 className="mb-2 text-sm font-bold text-paper">{CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? category}</h4>
            <div className="space-y-2">
              {categoryItems.map((item) => (
                <Card key={item.id} variant="default" padding="sm">
                  <CardContent className="flex items-center justify-between gap-3">
                    <ItemArtwork artworkUrl={item.artworkUrl} code={item.code} name={item.name} category={item.category} rarity={item.rarity} className="h-12 w-12" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-paper">{item.name} <span className="text-[11px] uppercase text-mist">{item.code}</span></p>
                      <p className="text-xs text-mist">
                        {item.listingPrice !== null
                          ? `Listed: ${item.listingPrice} ${item.listingCurrency}`
                          : 'Not listed in Marketplace yet'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={item.isActive ? 'success' : 'default'} size="sm">{item.isActive ? 'Active' : 'Inactive'}</Badge>
                      <Button variant="secondary" size="sm" isLoading={savingKey === item.id} onClick={() => handleSave({ ...item, isActive: !item.isActive })}>
                        {item.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ))
      )}
    </fieldset>
  );
}
