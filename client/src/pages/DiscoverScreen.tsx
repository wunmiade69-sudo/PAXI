import { useEffect, useState } from 'react';
import { Compass, ArrowUpRight, Star, Clock, X } from 'lucide-react';
import { toast } from 'sonner';
import BottomNav, { type NavTab } from '@/components/BottomNav';
import {
  CURATED_DAPPS,
  addRecent,
  getFavorites,
  getRecents,
  isFavorite,
  normalizeUrl,
  removeRecent,
  toggleFavorite,
  type DappEntry,
} from '@/lib/wallet/discover';

interface DiscoverScreenProps {
  onNavigate: (tab: NavTab) => void;
}

const CATEGORIES: DappEntry['category'][] = ['DEX', 'Aggregator', 'Lending', 'NFT', 'Bridge'];

export default function DiscoverScreen({ onNavigate }: DiscoverScreenProps) {
  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState(getRecents());
  const [favorites, setFavorites] = useState(getFavorites());

  useEffect(() => {
    setRecents(getRecents());
    setFavorites(getFavorites());
  }, []);

  const openLink = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    addRecent(url);
    setRecents(getRecents());
  };

  const handleGo = () => {
    try {
      const url = normalizeUrl(query);
      openLink(url);
      setQuery('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Enter a valid link');
    }
  };

  const handleToggleFavorite = (url: string) => {
    toggleFavorite(url);
    setFavorites(getFavorites());
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4">
          <h1 className="text-2xl font-bold text-accent">Discover</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        {/* Link bar */}
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleGo()}
            placeholder="Paste a dapp or airdrop link…"
            className="flex-1 bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50"
          />
          <button
            onClick={handleGo}
            className="shrink-0 bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm px-4 py-2.5 rounded-lg transition-colors"
          >
            Open
          </button>
        </div>

        {/* Favorites */}
        {favorites.length > 0 && (
          <section>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 px-1">
              <Star className="w-3.5 h-3.5" /> Favorites
            </h2>
            <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
              {favorites.map((link) => (
                <LinkRow
                  key={link.id}
                  label={link.label}
                  url={link.url}
                  onOpen={() => openLink(link.url)}
                  onToggleFavorite={() => handleToggleFavorite(link.url)}
                  isFav
                />
              ))}
            </div>
          </section>
        )}

        {/* Recents */}
        {recents.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-2 px-1">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Clock className="w-3.5 h-3.5" /> Recently Opened
              </h2>
            </div>
            <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
              {recents.map((link) => (
                <LinkRow
                  key={link.id}
                  label={link.label}
                  url={link.url}
                  onOpen={() => openLink(link.url)}
                  onToggleFavorite={() => handleToggleFavorite(link.url)}
                  isFav={isFavorite(link.url)}
                  onRemove={() => {
                    removeRecent(link.id);
                    setRecents(getRecents());
                  }}
                />
              ))}
            </div>
          </section>
        )}

        {/* Curated directory */}
        {CATEGORIES.map((category) => {
          const items = CURATED_DAPPS.filter((d) => d.category === category);
          if (items.length === 0) return null;
          return (
            <section key={category}>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 px-1">
                {category}
              </h2>
              <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
                {items.map((dapp) => (
                  <LinkRow
                    key={dapp.url}
                    label={dapp.name}
                    description={dapp.description}
                    url={dapp.url}
                    onOpen={() => openLink(dapp.url)}
                    onToggleFavorite={() => handleToggleFavorite(dapp.url)}
                    isFav={isFavorite(dapp.url)}
                  />
                ))}
              </div>
            </section>
          );
        })}

        {favorites.length === 0 && recents.length === 0 && (
          <div className="text-center py-6 text-muted-foreground">
            <Compass className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p className="text-xs">Tap a dapp below, or paste any link above to open it.</p>
          </div>
        )}
      </div>

      <BottomNav active="discover" onNavigate={onNavigate} />
    </div>
  );
}

function LinkRow({
  label,
  description,
  url,
  onOpen,
  onToggleFavorite,
  isFav,
  onRemove,
}: {
  label: string;
  description?: string;
  url: string;
  onOpen: () => void;
  onToggleFavorite: () => void;
  isFav: boolean;
  onRemove?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <button onClick={onOpen} className="flex items-center gap-3 flex-1 min-w-0 text-left">
        <span className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center font-bold text-accent shrink-0 uppercase">
          {label.charAt(0)}
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-foreground text-sm truncate">{label}</p>
          <p className="text-xs text-muted-foreground truncate">{description ?? url}</p>
        </div>
      </button>
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={onToggleFavorite}
          className={`p-1.5 transition-colors ${isFav ? 'text-accent' : 'text-muted-foreground hover:text-foreground'}`}
          aria-label="Toggle favorite"
        >
          <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
        </button>
        {onRemove && (
          <button onClick={onRemove} className="text-muted-foreground hover:text-foreground transition-colors p-1.5" aria-label="Remove from recent">
            <X className="w-4 h-4" />
          </button>
        )}
        <button onClick={onOpen} className="text-muted-foreground hover:text-foreground transition-colors p-1.5" aria-label="Open link">
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
