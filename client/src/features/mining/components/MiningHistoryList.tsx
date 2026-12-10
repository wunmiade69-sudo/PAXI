import React from 'react';
import { Card, CardContent } from '@/shared/components/ui';
import type { MiningHistory } from '../types/mining.types';

interface MiningHistoryListProps {
  history: MiningHistory[];
  isLoading?: boolean;
}

export const MiningHistoryList: React.FC<MiningHistoryListProps> = ({
  history,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-16 rounded-lg bg-slate-700 animate-pulse" />
        ))}
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <Card variant="default" padding="lg" className="text-center">
        <CardContent>
          <p className="text-slate-400">No mining history yet</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {history.map((item) => (
        <Card key={item.id} variant="default" padding="md">
          <CardContent className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-900/30">
                <span className="text-lg">✓</span>
              </div>
              <div>
                <p className="text-sm font-medium text-white">Mining Reward</p>
                <p className="text-xs text-slate-400">
                  {new Date(item.claimedAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold text-green-400">+{item.amount.toFixed(2)}</p>
              <p className="text-xs text-slate-500">PAXI</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default MiningHistoryList;

