import { ArrowLeft, ExternalLink, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { ABOUT_LINKS, APP_BUILD_NAME, APP_VERSION, SUPPORT_EMAIL, TOKEN_STORY } from '@/lib/appInfo';

interface AboutUsScreenProps {
  onBack: () => void;
}

export default function AboutUsScreen({ onBack }: AboutUsScreenProps) {
  const openLink = (url: string, label: string) => {
    if (url === '#') {
      toast.info(`${label} link isn't set up yet.`);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="min-h-screen bg-background pb-10">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center justify-between">
          <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <h1 className="text-lg font-bold text-accent">About Us</h1>
          <div className="w-10" />
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        <div className="glass-card text-center py-8">
          <h2 className="text-3xl font-bold text-accent mb-1">PAXI</h2>
          <p className="text-sm text-muted-foreground">Version {APP_VERSION}</p>
          <p className="text-xs text-muted-foreground mt-1">{APP_BUILD_NAME}</p>
        </div>

        <div className="glass-card space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Why PAXI</h3>
          {TOKEN_STORY.split('\n\n').map((paragraph, i) => (
            <p key={i} className="text-sm text-muted-foreground leading-relaxed">
              {paragraph}
            </p>
          ))}
        </div>

        <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
          {ABOUT_LINKS.map((link) => (
            <button
              key={link.label}
              onClick={() => openLink(link.url, link.label)}
              className="w-full flex items-center justify-between py-3.5 px-4 text-left hover:bg-foreground/5 transition-colors"
            >
              <span className="text-sm text-foreground">{link.label}</span>
              <ExternalLink className="w-4 h-4 text-muted-foreground" />
            </button>
          ))}
          <button
            onClick={() => (window.location.href = `mailto:${SUPPORT_EMAIL}`)}
            className="w-full flex items-center justify-between py-3.5 px-4 text-left hover:bg-foreground/5 transition-colors"
          >
            <span className="text-sm text-foreground">Contact Support</span>
            <Mail className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <p className="text-xs text-muted-foreground text-center px-4">
          PAXI Wallet is a non-custodial wallet - your keys never leave this device. Nobody, including us, can
          recover your funds if your recovery phrase is lost.
        </p>
      </div>
    </div>
  );
}
