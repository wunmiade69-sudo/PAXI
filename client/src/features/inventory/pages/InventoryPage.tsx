import React, { useEffect, useState } from 'react';
/** PAXI dark-gold inventory: server-catalog artwork is framed consistently beside untouched equip controls. */
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, Badge, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { getMyInventory, equipCosmetic, unequipCosmetic, type InventoryItem } from '../services/inventoryService';

const CATEGORY_LABELS: Record<string, string> = {
  cosmetic: '🎨 Cosmetics',
  ticket: '🎡 Tickets',
  key: '🗝️ Keys',
  mystery_box: '📦 Mystery Boxes',
  badge: '🏅 Badges',
  material: '🧱 Materials',
  other: '💠 Other',
};

export const InventoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setItems(await getMyInventory());
    } catch (err: any) {
      setError(err.message || 'Failed to load inventory');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggleEquip = async (item: InventoryItem) => {
    if (!item.cosmeticSlot || busyItemId) return;
    setBusyItemId(item.itemId);
    haptics.impact('light');
    try {
      if (item.isEquipped) {
        await unequipCosmetic(item.cosmeticSlot);
      } else {
        await equipCosmetic(item.itemId);
      }
      await load();
      window.dispatchEvent(new Event('paxi:inventory-updated'));
      haptics.notification('success');
    } catch (err: any) {
      setError(err.message || 'Action failed');
      haptics.notification('error');
    } finally {
      setBusyItemId(null);
    }
  };

  const grouped = items.reduce<Record<string, InventoryItem[]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Inventory" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <section className="relative overflow-hidden rounded-2xl border border-gold/20 bg-[radial-gradient(circle_at_88%_6%,rgba(242,184,75,0.16),transparent_38%),linear-gradient(140deg,rgba(23,18,42,0.98),rgba(10,10,22,0.98))] p-4 shadow-[0_16px_38px_rgba(3,2,12,0.22)]">
          <div aria-hidden="true" className="absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />
          <p className="relative text-[10px] font-bold uppercase tracking-[0.18em] text-gold/80">Collection ledger</p>
          <h2 className="relative mt-1 text-lg font-bold text-paper">Owned rewards & cosmetics</h2>
          <p className="relative mt-1 text-xs leading-5 text-mist">Your items and rewards are listed here. Item artwork is coming soon.</p>
        </section>

        {error && <div className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert"><p>{error}</p><Button variant="secondary" size="sm" className="mt-2" onClick={() => { void load(); }}>Refresh inventory</Button></div>}

        {isLoading ? (
          <SkeletonLoader count={4} variant="card" height="h-20" />
        ) : items.length === 0 && !error ? (
          <EmptyState
            title="Inventory is empty"
            description="Items you buy or win from the Marketplace, Spin Wheel, or Mystery Boxes show up here."
            icon="🎒"
          />
        ) : (
          Object.entries(grouped).map(([category, categoryItems]) => (
            <div key={category}>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-bold text-paper">{CATEGORY_LABELS[category] ?? category}</h4>
                <span className="rounded-full border border-paper/10 bg-ink/70 px-2 py-0.5 text-[10px] font-bold tabular-nums text-mist">{categoryItems.length}</span>
              </div>
              <div className="space-y-3">
                {categoryItems.map((item) => (
                  <Card key={item.itemId} variant="default" padding="md" className="group relative overflow-hidden border-gold/15 bg-[linear-gradient(135deg,rgba(21,18,39,0.98),rgba(11,11,24,0.98))] transition-all duration-200 hover:border-gold/35 hover:shadow-[0_12px_28px_rgba(3,2,12,0.2)]">
                    <div aria-hidden="true" className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-gold/75 to-transparent" />
                    <CardContent className="relative flex items-center gap-3">
                      <div aria-label="Artwork coming soon" title="Artwork coming soon" className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-white/8 bg-ink/70 text-gold/80">
                        <span aria-hidden="true" className="text-xl">✦</span>
                        <span className="text-center text-[8px] font-semibold uppercase tracking-wide text-mist">Artwork soon</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-paper">{item.name}</p>
                          {item.rarity && <Badge variant="secondary" size="sm">{item.rarity}</Badge>}
                          {item.isEquipped && <Badge variant="success" size="sm">✓ Equipped</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-mist">Owned quantity <span className="font-semibold text-paper tabular-nums">{item.quantity}</span></p>
                        {item.isEquippable && (
                          <Button
                            variant={item.isEquipped ? 'secondary' : 'primary'}
                            size="sm"
                            className="mt-3 min-w-24"
                            isLoading={busyItemId === item.itemId}
                            disabled={busyItemId !== null}
                            onClick={() => handleToggleEquip(item)}
                          >
                            {item.isEquipped ? 'Unequip' : 'Equip item'}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
};

export default InventoryPage;
