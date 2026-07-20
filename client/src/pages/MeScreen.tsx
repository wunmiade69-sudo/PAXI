import { useI18n } from '@/lib/i18n';
import { ChevronRight, PieChart, Wallet, ArrowLeftRight, Sparkles, BookUser, Gift, BookOpen, Info, Settings as SettingsIcon, BadgeCheck, Megaphone, ShieldCheck, Rocket, Globe2 } from 'lucide-react';
import BottomNav, { type NavTab } from '@/components/BottomNav';

interface MeScreenProps {
  onNavigate: (tab: NavTab) => void;
  onSettings: () => void;
  onAssetOverview: () => void;
  onTransactionRecords: () => void;
  onAddressBook: () => void;
  onManageWallets: () => void;
  onWalletGuide: () => void;
  onExperience: () => void;
  onInviteFriends: () => void;
  onAboutUs: () => void;
  onListToken: () => void;
  onStartCampaign: () => void;
  onCreateToken: () => void;
  onWeb3Browser: () => void;
  isAdmin?: boolean;
  onAdminReview?: () => void;
}

export default function MeScreen({
  onNavigate,
  onSettings,
  onAssetOverview,
  onTransactionRecords,
  onAddressBook,
  onManageWallets,
  onWalletGuide,
  onExperience,
  onInviteFriends,
  onAboutUs,
  onListToken,
  onStartCampaign,
  onCreateToken,
  onWeb3Browser,
  isAdmin,
  onAdminReview,
}: MeScreenProps) {
  const { t } = useI18n();
  const groups: Array<Array<{ label: string; icon: typeof Wallet; onClick: () => void; badge?: boolean }>> = [
    [
      { label: t('me_asset_overview'), icon: PieChart, onClick: onAssetOverview },
      { label: t('me_manage_wallets'), icon: Wallet, onClick: onManageWallets },
      { label: t('me_transaction_records'), icon: ArrowLeftRight, onClick: onTransactionRecords },
    ],
    [
      { label: t('me_create_token'), icon: Rocket, onClick: onCreateToken },
      { label: t('me_list_token'), icon: BadgeCheck, onClick: onListToken },
      { label: t('me_start_campaign'), icon: Megaphone, onClick: onStartCampaign },
    ],
    [
      { label: 'Web3 Browser', icon: Globe2, onClick: onWeb3Browser },
      { label: 'Experience', icon: Sparkles, onClick: onExperience },
      { label: 'Address Book', icon: BookUser, onClick: onAddressBook },
    ],
    [
      { label: 'Invite Friends', icon: Gift, onClick: onInviteFriends },
      { label: 'Wallet Guide', icon: BookOpen, onClick: onWalletGuide },
      { label: 'About Us', icon: Info, onClick: onAboutUs },
      { label: 'Settings', icon: SettingsIcon, onClick: onSettings },
      ...(isAdmin && onAdminReview ? [{ label: t('me_admin_review'), icon: ShieldCheck, onClick: onAdminReview }] : []),
    ],
  ];


  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-accent">Me</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-4">
        {groups.map((items, i) => (
          <div key={i} className="glass-card divide-y divide-white/5 overflow-hidden">
            {items.map(({ label, icon: Icon, onClick, badge }) => (
              <button
                key={label}
                onClick={onClick}
                className="w-full flex items-center justify-between py-4 px-1 text-left hover:bg-foreground/5 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-5 h-5 text-muted-foreground" />
                  <span className="text-foreground text-sm">{label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {badge && <span className="w-2 h-2 rounded-full bg-orange-500" />}
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </button>
            ))}
          </div>
        ))}
      </div>

      <BottomNav active="me" onNavigate={onNavigate} />
    </div>
  );
}
