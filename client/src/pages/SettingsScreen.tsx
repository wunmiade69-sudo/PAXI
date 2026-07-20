import { useState } from 'react';
import { LogOut, ChevronRight, ArrowLeft, ShieldCheck, Upload, Moon, Fingerprint, Globe, Coins, Trash2, Flag } from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '@/contexts/ThemeContext';
import { disableBiometricUnlock, isBiometricEnabledOnVault, wipeVault } from '@/lib/wallet/vault';
import { useI18n, LANGUAGES, type LangCode } from '@/lib/i18n';

interface SettingsScreenProps {
  onBack: () => void;
  onLogout: () => void;
  onBackupWallet: () => void;
  onExportWallet: () => void;
  onReportIssue: () => void;
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'INR'];

export default function SettingsScreen({ onBack, onLogout, onBackupWallet, onExportWallet, onReportIssue }: SettingsScreenProps) {
  const { theme, toggleTheme, switchable } = useTheme();
  const { lang, setLang, t } = useI18n();
  const [currency, setCurrency] = useState(() => localStorage.getItem('paxi-currency') ?? 'USD');
  const [biometricOn, setBiometricOn] = useState(isBiometricEnabledOnVault());
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);

  const handleCurrencyChange = () => {
    const idx = CURRENCIES.indexOf(currency);
    const next = CURRENCIES[(idx + 1) % CURRENCIES.length];
    setCurrency(next);
    localStorage.setItem('paxi-currency', next);
  };

  const handleSelectLanguage = (code: LangCode) => {
    setLang(code);
    setShowLanguagePicker(false);
    toast.success(`${LANGUAGES.find((l) => l.code === code)?.label} selected`);
  };

  const handleToggleBiometric = () => {
    if (biometricOn) {
      disableBiometricUnlock();
      setBiometricOn(false);
      toast.success('Biometric unlock disabled');
    } else {
      toast.info('To enable biometric unlock, log out and set it up again from the PIN screen for now.');
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 py-8">
      <div className="flex items-center justify-between mb-8">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="text-lg font-semibold text-foreground">{t('settings_title')}</h1>
        <div className="w-12" />
      </div>

      <div className="max-w-md mx-auto w-full space-y-6">
        <div className="border-b border-border pb-4">
          <h4 className="text-sm font-semibold text-foreground mb-3">{t('settings_wallet')}</h4>
          <button
            onClick={onBackupWallet}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-muted-foreground" />
              {t('settings_backup')}
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button
            onClick={onExportWallet}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors mt-2"
          >
            <span className="flex items-center gap-2.5">
              <Upload className="w-4 h-4 text-muted-foreground" />
              {t('settings_export')}
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="border-b border-border pb-4">
          <h4 className="text-sm font-semibold text-foreground mb-3">{t('settings_preferences')}</h4>
          <button
            onClick={switchable ? toggleTheme : undefined}
            disabled={!switchable}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              <Moon className="w-4 h-4 text-muted-foreground" />
              {t('settings_dark_mode')}
            </span>
            <span className="text-xs text-muted-foreground">{theme === 'dark' ? 'On' : 'Off'}</span>
          </button>
          <button
            onClick={handleToggleBiometric}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors mt-2"
          >
            <span className="flex items-center gap-2.5">
              <Fingerprint className="w-4 h-4 text-muted-foreground" />
              {t('settings_biometric')}
            </span>
            <span className="text-xs text-muted-foreground">{biometricOn ? 'On' : 'Off'}</span>
          </button>
          <button
            onClick={() => setShowLanguagePicker((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors mt-2"
          >
            <span className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-muted-foreground" />
              {t('settings_language')}
            </span>
            <span className="text-xs text-muted-foreground">{LANGUAGES.find((l) => l.code === lang)?.label}</span>
          </button>
          {showLanguagePicker && (
            <div className="mt-2 bg-secondary rounded-lg overflow-hidden divide-y divide-border">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  onClick={() => handleSelectLanguage(l.code)}
                  className={`w-full flex items-center justify-between px-4 py-2.5 text-sm transition-colors ${
                    l.code === lang ? 'text-accent font-semibold' : 'text-foreground/80 hover:bg-muted'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={handleCurrencyChange}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors mt-2"
          >
            <span className="flex items-center gap-2.5">
              <Coins className="w-4 h-4 text-muted-foreground" />
              {t('settings_currency')}
            </span>
            <span className="text-xs text-muted-foreground">{currency}</span>
          </button>
        </div>

        <div className="border-b border-border pb-4">
          <button
            onClick={onReportIssue}
            className="w-full flex items-center justify-between px-4 py-3 bg-secondary hover:bg-muted rounded-lg text-sm text-foreground/80 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Flag className="w-4 h-4 text-muted-foreground" />
              {t('settings_report_issue')}
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="space-y-2">
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center px-4 py-3 bg-destructive/10 hover:bg-destructive/15 border border-destructive/30 rounded-lg text-sm text-destructive transition-colors font-semibold"
          >
            <LogOut className="w-4 h-4 mr-2" />
            {t('settings_lock')}
          </button>
          <button
            onClick={async () => {
              if (
                confirm(
                  'This removes the wallet from this device. Make sure you\'ve backed up your recovery phrase - it cannot be undone.'
                )
              ) {
                await wipeVault();
                window.location.reload();
              }
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-secondary hover:bg-destructive/10 border border-border hover:border-destructive/40 rounded-lg text-sm text-muted-foreground hover:text-destructive transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            {t('settings_remove')}
          </button>
        </div>
      </div>
    </div>
  );
}
