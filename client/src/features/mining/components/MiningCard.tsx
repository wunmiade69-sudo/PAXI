import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, Button, ProgressBar } from '@/shared/components/ui';
import { createPulseAnimation } from '@/shared/utils/animations';

interface MiningCardProps {
  isActive: boolean;
  earnedAmount: number;
  endsAt?: string;
  onStart?: () => void;
  onClaim?: () => void;
  canClaim?: boolean;
}

export const MiningCard: React.FC<MiningCardProps> = ({
  isActive,
  earnedAmount,
  endsAt,
  onStart,
  onClaim,
  canClaim = false,
}) => {
  const [timeLeft, setTimeLeft] = useState<string>('');
  const [progress, setProgress] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isActive && cardRef.current) {
      createPulseAnimation(cardRef.current, 0.98, 1.02, 2000);
    }
  }, [isActive]);

  useEffect(() => {
    if (!endsAt) return;

    const updateTimer = () => {
      const now = new Date().getTime();
      const end = new Date(endsAt).getTime();
      const diff = end - now;

      if (diff <= 0) {
        setTimeLeft('Ready to claim!');
        setProgress(100);
        return;
      }

      const totalDuration = 6 * 60 * 60 * 1000; // 6 hours
      const elapsed = totalDuration - diff;
      setProgress((elapsed / totalDuration) * 100);

      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft(`${hours}h ${minutes}m ${seconds}s`);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [endsAt]);

  return (
    <Card
      ref={cardRef}
      variant={isActive ? 'gradient' : 'default'}
      padding="lg"
      className="mb-6"
    >
      <CardContent className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white">Mining Session</h3>
          {isActive && (
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-green-500 animate-pulse" />
              <span className="text-xs font-medium text-green-400">Active</span>
            </div>
          )}
        </div>

        {isActive ? (
          <>
            {/* Earned Amount */}
            <div className="text-center py-6">
              <p className="text-sm text-slate-400 mb-2">Currently Earning</p>
              <div className="mb-2 flex items-baseline justify-center gap-2">
                <span className="text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">
                  {earnedAmount.toFixed(2)}
                </span>
                <span className="text-lg text-slate-400">PAXI</span>
              </div>
              <p className="text-xs text-slate-500">≈ ${(earnedAmount * 0.5).toFixed(2)} USD</p>
            </div>

            {/* Progress Bar */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs text-slate-400">Session Progress</span>
                <span className="text-xs font-mono text-blue-400">{Math.round(progress)}%</span>
              </div>
              <ProgressBar value={progress} max={100} variant="gradient" animated />
            </div>

            {/* Timer */}
            <div className="rounded-lg bg-slate-700/30 p-4 text-center border border-slate-700">
              <p className="text-xs text-slate-400 mb-1">Time Remaining</p>
              <p className="text-2xl font-mono font-bold text-blue-400">{timeLeft}</p>
            </div>

            {/* Claim Button */}
            {canClaim && (
              <Button
                variant="success"
                size="lg"
                fullWidth
                onClick={onClaim}
                className="animate-pulse"
              >
                🎉 Claim Reward
              </Button>
            )}
          </>
        ) : (
          <div className="text-center py-6">
            <div className="mb-6 text-5xl">⛏️</div>
            <p className="mb-4 text-slate-400">No active mining session</p>
            <Button variant="primary" size="lg" fullWidth onClick={onStart}>
              Start Mining
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default MiningCard;

