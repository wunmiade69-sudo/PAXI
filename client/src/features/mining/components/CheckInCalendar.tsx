import React from 'react';
import { Card, CardContent, Button } from '@/shared/components/ui';
import type { CheckInReward, CheckInStreak } from '../types/mining.types';

interface CheckInCalendarProps {
  rewards: CheckInReward[];
  streak: CheckInStreak;
  onCheckIn?: () => void;
  canCheckIn?: boolean;
}

export const CheckInCalendar: React.FC<CheckInCalendarProps> = ({
  rewards,
  streak,
  onCheckIn,
  canCheckIn = true,
}) => {
  return (
    <div className="space-y-4">
      {/* Streak Info */}
      <Card variant="gradient" padding="lg">
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="text-center">
              <p className="text-3xl font-bold text-orange-400">{streak.current}</p>
              <p className="text-xs text-slate-400 mt-1">Current Streak</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-purple-400">{streak.longest}</p>
              <p className="text-xs text-slate-400 mt-1">Longest Streak</p>
            </div>
          </div>
          {canCheckIn && (
            <Button variant="success" size="lg" fullWidth onClick={onCheckIn}>
              Check In Today
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Rewards Grid */}
      <div>
        <h3 className="mb-3 font-semibold text-white">7-Day Rewards</h3>
        <div className="grid grid-cols-7 gap-2">
          {rewards.map((reward) => (
            <div
              key={reward.day}
              className={`flex flex-col items-center justify-center rounded-lg p-3 text-center ${
                reward.isClaimed
                  ? 'bg-green-900/30 border border-green-700'
                  : 'bg-slate-700/30 border border-slate-700'
              }`}
            >
              <p className="text-xs text-slate-400 mb-1">Day {reward.day}</p>
              <p className="text-sm font-bold text-white">{reward.amount}</p>
              {reward.isClaimed && (
                <p className="text-xs text-green-400 mt-1">✓</p>
              )}
              {reward.multiplier > 1 && (
                <p className="text-xs text-yellow-400 mt-1">×{reward.multiplier}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default CheckInCalendar;

