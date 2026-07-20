import { useEffect, useState } from 'react';
import { Zap, ShieldCheck, Globe2 } from 'lucide-react';

interface SplashScreenProps {
  onComplete: () => void;
}

export default function SplashScreen({ onComplete }: SplashScreenProps) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onComplete, 500);
    }, 3500);

    return () => clearTimeout(timer);
  }, [onComplete]);

  if (!isVisible) {
    return null;
  }

  return (
    <div className="fixed inset-0 bg-background flex items-center justify-center z-50 overflow-hidden">
      {/* Animated background glow */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-accent/20 rounded-full blur-3xl animate-pulse" />
      </div>

      {/* Content */}
      <div className="relative z-10 text-center px-6 animate-fade-in">
        {/* PAXI Logo */}
        <div className="mb-8 animate-slide-up">
          <h1 className="text-7xl font-bold text-accent mb-2 tracking-wider">PAXI</h1>
          <div className="h-1 w-24 bg-gradient-to-r from-transparent via-accent to-transparent mx-auto" />
        </div>

        {/* Tagline */}
        <p className="text-xl text-foreground/80 mb-12 font-light tracking-wide animate-slide-up" style={{ animationDelay: '0.2s' }}>
          Powering Digital Freedom
        </p>

        {/* Features */}
        <div className="space-y-3 mb-12 animate-slide-up" style={{ animationDelay: '0.4s' }}>
          <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <Zap className="w-4 h-4 text-accent" />
            <span>Fast Transactions</span>
          </div>
          <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <ShieldCheck className="w-4 h-4 text-accent" />
            <span>Secure Non-Custodial</span>
          </div>
          <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <Globe2 className="w-4 h-4 text-accent" />
            <span>Multi-Chain Support</span>
          </div>
        </div>

        {/* Loading indicator */}
        <div className="flex justify-center gap-2 animate-slide-up" style={{ animationDelay: '0.6s' }}>
          <div className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0s' }} />
          <div className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
          <div className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0.4s' }} />
        </div>
      </div>
    </div>
  );
}
