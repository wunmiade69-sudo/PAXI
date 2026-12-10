import React from 'react';
import { Card, CardContent, ProgressBar } from '@/shared/components/ui';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import { CalendarCheck, ClipboardCheck, Tv } from 'lucide-react';

// PAXI Telegram-native dark console: daily momentum is a compact operational status rail with blue route and gold value signals.

interface DailyProgressCardProps {
  checkInCompleted: boolean;
  tasksCompleted: number;
  totalTasks: number;
  miningActive: boolean;
  adsWatchedToday?: number;
  checkInRewardPreview?: number;
}

interface MissionTileProps {
  icon: React.ReactNode;
  label: string;
  reward: string;
  current: number;
  total: number;
  done: boolean;
  path: string;
}

const MissionTile: React.FC<MissionTileProps> = ({ icon, label, reward, current, total, done, path }) => (
  <Link
    to={path}
    onClick={() => haptics.selection()}
    className="group relative flex min-h-[128px] flex-col gap-2 overflow-hidden rounded-xl border border-paper/8 bg-ink/70 p-3 transition-[border-color,transform] duration-150 hover:border-telegram/30 active:scale-[0.98]"
  >
    <span aria-hidden="true" className="absolute left-0 top-0 h-0.5 w-7 bg-telegram/75 transition-all duration-150 group-hover:w-full" />
    <div className="flex items-center justify-between">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/15 bg-gold/10 text-gold shadow-[0_6px_16px_rgba(242,184,75,0.08)]">{icon}</span>
      {done && <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-success">Done</span>}
    </div>
    <div>
      <p className="text-sm font-medium text-paper">{label}</p>
      <p className="text-[11px] font-medium text-gold">{reward}</p>
    </div>
    {total > 0 && <ProgressBar value={current} max={total} variant={done ? 'success' : 'gradient'} size="sm" />}
    <p className="text-right text-[10px] tabular-nums text-mist">
      {total > 0 ? `${current}/${total}` : 'No tasks available'}
    </p>
  </Link>
);

export const DailyProgressCard: React.FC<DailyProgressCardProps> = ({
  checkInCompleted,
  tasksCompleted,
  totalTasks,
  miningActive,
  adsWatchedToday = 0,
  checkInRewardPreview,
}) => {
  return (
    <Card variant="default" padding="lg" className="relative mb-6 overflow-hidden border border-gold/15 bg-surface shadow-[0_14px_32px_rgba(3,2,12,0.15)]">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-telegram/70 via-gold/45 to-transparent" />
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="border-l-2 border-telegram/70 pl-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">Today’s rhythm</p>
            <h3 className="mt-0.5 font-display font-semibold tracking-tight text-paper">Daily momentum</h3>
          </div>
          <span className="rounded-full border border-gold/20 bg-gold/8 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-gold shadow-[0_5px_14px_rgba(242,184,75,0.08)]">3 actions</span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <MissionTile
            icon={<CalendarCheck size={17} strokeWidth={1.9} />}
            label="Check-in"
            reward={checkInRewardPreview !== undefined ? `+${checkInRewardPreview.toLocaleString()} PTS next` : 'View check-in reward'}
            current={checkInCompleted ? 1 : 0}
            total={1}
            done={checkInCompleted}
            path="/checkin"
          />
          <MissionTile
            icon={<Tv size={17} strokeWidth={1.9} />}
            label="Watch Ads"
            reward="100 PTS / ad"
            current={adsWatchedToday ?? 0}
            total={15}
            done={(adsWatchedToday ?? 0) >= 15}
            path="/"
          />
          <MissionTile
            icon={<ClipboardCheck size={17} strokeWidth={1.9} />}
            label="Tasks"
            reward="View task rewards"
            current={tasksCompleted}
            total={totalTasks}
            done={totalTasks > 0 && tasksCompleted >= totalTasks}
            path="/tasks"
          />
        </div>

        {miningActive && (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-mist"><span className="h-1.5 w-1.5 rounded-full bg-success shadow-[0_0_10px_rgba(67,209,122,0.8)]" />Mining is active — keep it running for bonus XP.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default DailyProgressCard;
