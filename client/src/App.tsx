import { useEffect, useState } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from './contexts/ThemeContext';
import ErrorBoundary from './components/ErrorBoundary';
import SplashScreen from './pages/SplashScreen';
import WelcomeScreen from './pages/WelcomeScreen';
import CreateWallet from './pages/CreateWallet';
import ImportWallet from './pages/ImportWallet';
import VerifyRecoveryPhrase from './pages/VerifyRecoveryPhrase';
import PINSetup from './pages/PINSetup';
import BiometricSetup from './pages/BiometricSetup';
import LoginScreen from './pages/LoginScreen';
import Dashboard from './pages/Dashboard';
import SendScreen from './pages/SendScreen';
import ReceiveScreen from './pages/ReceiveScreen';
import AddTokenScreen from './pages/AddTokenScreen';
import AssetDetailScreen from './pages/AssetDetailScreen';
import type { AssetConfig } from './lib/wallet/chains';
import type { AssetBalance } from './lib/wallet/balances';
import SettingsScreen from './pages/SettingsScreen';
import BackupWallet from './pages/BackupWallet';
import ExportWallet from './pages/ExportWallet';
import MeScreen from './pages/MeScreen';
import MarketsScreen from './pages/MarketsScreen';
import SwapScreen from './pages/SwapScreen';
import DiscoverScreen from './pages/DiscoverScreen';
import TransactionHistoryScreen from './pages/TransactionHistoryScreen';
import AddressBookScreen from './pages/AddressBookScreen';
import ManageWalletsScreen from './pages/ManageWalletsScreen';
import WalletGuideScreen from './pages/WalletGuideScreen';
import ExperienceScreen from './pages/ExperienceScreen';
import InviteFriendsScreen from './pages/InviteFriendsScreen';
import AboutUsScreen from './pages/AboutUsScreen';
import ListingSubmitScreen from './pages/ListingSubmitScreen';
import CampaignCreateScreen from './pages/CampaignCreateScreen';
import AdminReviewScreen from './pages/AdminReviewScreen';
import CreateTokenScreen from './pages/CreateTokenScreen';
import ReportIssueScreen from './pages/ReportIssueScreen';
import Web3BrowserScreen from './pages/Web3BrowserScreen';
import { useAuth } from './_core/hooks/useAuth';
import type { NavTab } from './components/BottomNav';
import { generateWallet, importWallet as importWalletEngine } from './lib/wallet/engine';
import { createVault, hasWallet, lock } from './lib/wallet/vault';

type AppScreen =
  | 'splash'
  | 'welcome'
  | 'create-wallet'
  | 'import-wallet'
  | 'verify-recovery-phrase'
  | 'pin-setup'
  | 'biometric-setup'
  | 'login'
  | 'dashboard'
  | 'send'
  | 'receive'
  | 'add-token'
  | 'asset-detail'
  | 'settings'
  | 'backup-wallet'
  | 'export-wallet'
  | 'me'
  | 'markets'
  | 'trade'
  | 'discover'
  | 'tx-history'
  | 'address-book'
  | 'manage-wallets'
  | 'wallet-guide'
  | 'experience'
  | 'invite-friends'
  | 'about-us'
  | 'listing-submit'
  | 'campaign-create'
  | 'admin-review'
  | 'create-token'
  | 'report-issue'
  | 'web3-browser';

function App() {
  const { user } = useAuth();
  const [currentScreen, setCurrentScreen] = useState<AppScreen>('splash');
  const [pendingMnemonic, setPendingMnemonic] = useState('');
  const [pendingAddress, setPendingAddress] = useState('');
  const [pendingPin, setPendingPin] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<{ asset: AssetConfig; balance: AssetBalance | undefined } | null>(
    null
  );
  const [assetDetailOrigin, setAssetDetailOrigin] = useState<'dashboard' | 'markets'>('dashboard');

  // On first mount: existing wallet -> ask for PIN/biometric. New device -> welcome.
  useEffect(() => {
    if (hasWallet()) {
      setCurrentScreen('login');
    }
  }, []);

  const handleSplashComplete = () => {
    setCurrentScreen(hasWallet() ? 'login' : 'welcome');
  };

  const handleCreateWallet = () => {
    const generated = generateWallet();
    setPendingMnemonic(generated.mnemonic);
    setPendingAddress(generated.evmAddress);
    setCurrentScreen('create-wallet');
  };

  const handleImportWallet = () => {
    setCurrentScreen('import-wallet');
  };

  const handleRecoveryPhraseGenerated = () => {
    setCurrentScreen('verify-recovery-phrase');
  };

  const handleRecoveryPhraseVerified = () => {
    setCurrentScreen('pin-setup');
  };

  const handleImportPhrase = (phrase: string) => {
    const imported = importWalletEngine(phrase);
    setPendingMnemonic(imported.mnemonic);
    setPendingAddress(imported.evmAddress);
    setCurrentScreen('pin-setup');
  };

  const handlePINSet = async (newPin: string) => {
    // Create the vault right away so biometric setup (next screen) has
    // something to attach to; the PIN is kept in state only long enough
    // to let the user optionally wrap it for biometric unlock.
    await createVault(pendingMnemonic, pendingAddress, newPin);
    setPendingPin(newPin);
    setCurrentScreen('biometric-setup');
  };

  const handleBiometricSetup = () => {
    // Clear the transient PIN from state now that it's safely in the vault.
    setPendingPin('');
    setPendingMnemonic('');
    setCurrentScreen('dashboard');
  };

  const handleUnlocked = () => {
    setCurrentScreen('dashboard');
  };

  const handleNavigate = (tab: NavTab) => {
    setCurrentScreen(
      tab === 'assets' ? 'dashboard' : tab === 'markets' ? 'markets' : tab === 'trade' ? 'trade' : tab === 'discover' ? 'discover' : 'me'
    );
  };

  const handleLock = () => {
    lock();
    setCurrentScreen('login');
  };

  const handleBack = () => {
    if (currentScreen === 'create-wallet') {
      setCurrentScreen('welcome');
    } else if (currentScreen === 'import-wallet') {
      setCurrentScreen('welcome');
    } else if (currentScreen === 'verify-recovery-phrase') {
      setCurrentScreen('create-wallet');
    } else if (currentScreen === 'pin-setup') {
      setCurrentScreen(pendingMnemonic ? 'verify-recovery-phrase' : 'welcome');
    } else if (currentScreen === 'biometric-setup') {
      setCurrentScreen('pin-setup');
    } else if (
      currentScreen === 'send' ||
      currentScreen === 'receive' ||
      currentScreen === 'add-token'
    ) {
      setCurrentScreen('dashboard');
    } else if (currentScreen === 'asset-detail') {
      setCurrentScreen(assetDetailOrigin);
    } else if (currentScreen === 'settings') {
      setCurrentScreen('me');
    } else if (currentScreen === 'backup-wallet' || currentScreen === 'export-wallet' || currentScreen === 'report-issue') {
      setCurrentScreen('settings');
    } else if (currentScreen === 'tx-history') {
      setCurrentScreen('me');
    } else if (currentScreen === 'address-book') {
      setCurrentScreen('me');
    } else if (currentScreen === 'manage-wallets' || currentScreen === 'wallet-guide') {
      setCurrentScreen('me');
    } else if (currentScreen === 'experience' || currentScreen === 'invite-friends' || currentScreen === 'about-us') {
      setCurrentScreen('me');
    } else if (
      currentScreen === 'listing-submit' ||
      currentScreen === 'campaign-create' ||
      currentScreen === 'admin-review' ||
      currentScreen === 'create-token' ||
      currentScreen === 'web3-browser'
    ) {
      setCurrentScreen('me');
    }
  };

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark" switchable={true}>
        <TooltipProvider>
          <Toaster />

          {currentScreen === 'splash' && <SplashScreen onComplete={handleSplashComplete} />}

          {currentScreen === 'welcome' && (
            <WelcomeScreen onCreateWallet={handleCreateWallet} onImportWallet={handleImportWallet} />
          )}

          {currentScreen === 'create-wallet' && (
            <CreateWallet
              mnemonic={pendingMnemonic}
              onRecoveryPhraseGenerated={handleRecoveryPhraseGenerated}
              onBack={handleBack}
            />
          )}

          {currentScreen === 'import-wallet' && (
            <ImportWallet onImportPhrase={handleImportPhrase} onBack={handleBack} />
          )}

          {currentScreen === 'verify-recovery-phrase' && (
            <VerifyRecoveryPhrase
              recoveryPhrase={pendingMnemonic}
              onVerified={handleRecoveryPhraseVerified}
              onBack={handleBack}
            />
          )}

          {currentScreen === 'pin-setup' && <PINSetup onPINSet={handlePINSet} onBack={handleBack} />}

          {currentScreen === 'biometric-setup' && (
            <BiometricSetup pin={pendingPin} onBiometricSetup={handleBiometricSetup} onBack={handleBack} />
          )}

          {currentScreen === 'login' && <LoginScreen onUnlocked={handleUnlocked} />}

          {currentScreen === 'dashboard' && (
            <Dashboard
              onSend={() => setCurrentScreen('send')}
              onReceive={() => setCurrentScreen('receive')}
              onAddToken={() => setCurrentScreen('add-token')}
              onNavigate={handleNavigate}
              onSelectAsset={(asset, balance) => {
                setSelectedAsset({ asset, balance });
                setAssetDetailOrigin('dashboard');
                setCurrentScreen('asset-detail');
              }}
            />
          )}

          {currentScreen === 'me' && (
            <MeScreen
              onNavigate={handleNavigate}
              onSettings={() => setCurrentScreen('settings')}
              onAssetOverview={() => setCurrentScreen('dashboard')}
              onTransactionRecords={() => setCurrentScreen('tx-history')}
              onAddressBook={() => setCurrentScreen('address-book')}
              onManageWallets={() => setCurrentScreen('manage-wallets')}
              onWalletGuide={() => setCurrentScreen('wallet-guide')}
              onExperience={() => setCurrentScreen('experience')}
              onInviteFriends={() => setCurrentScreen('invite-friends')}
              onAboutUs={() => setCurrentScreen('about-us')}
              onListToken={() => setCurrentScreen('listing-submit')}
              onStartCampaign={() => setCurrentScreen('campaign-create')}
              onCreateToken={() => setCurrentScreen('create-token')}
              onWeb3Browser={() => setCurrentScreen('web3-browser')}
              isAdmin={user?.role === 'admin'}
              onAdminReview={() => setCurrentScreen('admin-review')}
            />
          )}
          {currentScreen === 'markets' && (
            <MarketsScreen
              onNavigate={handleNavigate}
              onSelectAsset={(asset, balance) => {
                setSelectedAsset({ asset, balance });
                setAssetDetailOrigin('markets');
                setCurrentScreen('asset-detail');
              }}
            />
          )}
          {currentScreen === 'trade' && <SwapScreen onNavigate={handleNavigate} />}
          {currentScreen === 'discover' && <DiscoverScreen onNavigate={handleNavigate} />}

          {currentScreen === 'send' && <SendScreen onBack={handleBack} />}
          {currentScreen === 'receive' && <ReceiveScreen onBack={handleBack} />}
          {currentScreen === 'add-token' && (
            <AddTokenScreen onBack={handleBack} onAdded={() => setCurrentScreen('dashboard')} />
          )}
          {currentScreen === 'asset-detail' && selectedAsset && (
            <AssetDetailScreen
              asset={selectedAsset.asset}
              balance={selectedAsset.balance}
              onBack={handleBack}
              onSend={() => setCurrentScreen('send')}
              onReceive={() => setCurrentScreen('receive')}
            />
          )}

          {currentScreen === 'settings' && (
            <SettingsScreen
              onBack={handleBack}
              onLogout={handleLock}
              onBackupWallet={() => setCurrentScreen('backup-wallet')}
              onExportWallet={() => setCurrentScreen('export-wallet')}
              onReportIssue={() => setCurrentScreen('report-issue')}
            />
          )}

          {currentScreen === 'report-issue' && <ReportIssueScreen onBack={handleBack} />}
          {currentScreen === 'web3-browser' && <Web3BrowserScreen onBack={handleBack} />}

          {currentScreen === 'backup-wallet' && <BackupWallet onBack={handleBack} />}
          {currentScreen === 'export-wallet' && <ExportWallet onBack={handleBack} />}
          {currentScreen === 'tx-history' && <TransactionHistoryScreen onBack={handleBack} />}
          {currentScreen === 'address-book' && <AddressBookScreen onBack={handleBack} />}
          {currentScreen === 'manage-wallets' && (
            <ManageWalletsScreen onBack={handleBack} onWalletChanged={() => {}} />
          )}
          {currentScreen === 'wallet-guide' && <WalletGuideScreen onBack={handleBack} />}
          {currentScreen === 'experience' && <ExperienceScreen onBack={handleBack} />}
          {currentScreen === 'invite-friends' && <InviteFriendsScreen onBack={handleBack} />}
          {currentScreen === 'about-us' && <AboutUsScreen onBack={handleBack} />}
          {currentScreen === 'listing-submit' && <ListingSubmitScreen onBack={handleBack} />}
          {currentScreen === 'campaign-create' && <CampaignCreateScreen onBack={handleBack} />}
          {currentScreen === 'admin-review' && <AdminReviewScreen onBack={handleBack} />}
          {currentScreen === 'create-token' && <CreateTokenScreen onBack={handleBack} />}
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
