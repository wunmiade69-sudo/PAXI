import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, ProgressBar, Badge, Tabs, type TabItem } from '@/shared/components/ui';

interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  progress: number;
  maxProgress: number;
  reward: number;
  isCompleted: boolean;
  completedAt?: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
}

const achievements: Achievement[] = [
  {
    id: '1',
    name: 'First Steps',
    description: 'Complete your first mining session',
    icon: '👣',
    progress: 1,
    maxProgress: 1,
    reward: 100,
    isCompleted: true,
    completedAt: new Date().toISOString(),
    rarity: 'common',
  },
  {
    id: '2',
    name: 'Mining Master',
    description: 'Complete 50 mining sessions',
    icon: '⛏️',
    progress: 23,
    maxProgress: 50,
    reward: 500,
    isCompleted: false,
    rarity: 'rare',
  },
  {
    id: '3',
    name: 'Social Butterfly',
    description: 'Refer 10 friends',
    icon: '🦋',
    progress: 5,
    maxProgress: 10,
    reward: 1000,
    isCompleted: false,
    rarity: 'epic',
  },
  {
    id: '4',
    name: 'Legend',
    description: 'Reach level 50',
    icon: '👑',
    progress: 15,
    maxProgress: 50,
    reward: 5000,
    isCompleted: false,
    rarity: 'legendary',
  },
];

const AchievementCard: React.FC<{ achievement: Achievement }> = ({ achievement }) => {
  // const _progressPercentage = (achievement.progress / achievement.maxProgress) * 100;

  return (
    <Card
      variant={achievement.isCompleted ? 'default' : 'default'}
      padding="md"
      className={`mb-3 border-l-4 ${
        achievement.isCompleted
          ? 'border-l-green-500'
          : achievement.rarity === 'legendary'
          ? 'border-l-yellow-500'
          : achievement.rarity === 'epic'
          ? 'border-l-purple-500'
          : 'border-l-blue-500'
      }`}
    >
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3">
            <span className="text-3xl">{achievement.icon}</span>
            <div>
              <h4 className="font-semibold text-white">{achievement.name}</h4>
              <p className="text-xs text-slate-400">{achievement.description}</p>
            </div>
          </div>
          <Badge variant={achievement.rarity === 'common' ? 'default' : achievement.rarity === 'rare' ? 'info' : achievement.rarity === 'epic' ? 'warning' : 'premium'} size="sm">
            +{achievement.reward}
          </Badge>
        </div>

        {achievement.isCompleted ? (
          <div className="rounded-lg bg-green-900/20 border border-green-700 p-2 text-center">
            <p className="text-xs text-green-400">✓ Completed</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Progress</span>
              <span className="font-mono text-blue-400">
                {achievement.progress}/{achievement.maxProgress}
              </span>
            </div>
            <ProgressBar value={achievement.progress} max={achievement.maxProgress} />
          </>
        )}
      </CardContent>
    </Card>
  );
};

export const AchievementsPageV2: React.FC = () => {
  const navigate = useNavigate();
  const [_activeTab, setActiveTab] = useState('all');

  const completedAchievements = achievements.filter((a) => a.isCompleted);
  const inProgressAchievements = achievements.filter((a) => !a.isCompleted);

  const tabs: TabItem[] = [
    {
      id: 'all',
      label: 'All',
      badge: achievements.length,
      content: (
        <div>
          {achievements.map((achievement) => (
            <AchievementCard key={achievement.id} achievement={achievement} />
          ))}
        </div>
      ),
    },
    {
      id: 'completed',
      label: 'Completed',
      badge: completedAchievements.length,
      content: (
        <div>
          {completedAchievements.length > 0 ? (
            completedAchievements.map((achievement) => (
              <AchievementCard key={achievement.id} achievement={achievement} />
            ))
          ) : (
            <Card variant="default" padding="lg" className="text-center">
              <CardContent>
                <p className="text-slate-400">No completed achievements yet</p>
              </CardContent>
            </Card>
          )}
        </div>
      ),
    },
    {
      id: 'progress',
      label: 'In Progress',
      badge: inProgressAchievements.length,
      content: (
        <div>
          {inProgressAchievements.map((achievement) => (
            <AchievementCard key={achievement.id} achievement={achievement} />
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 pb-24">
      <TopHeader
        title="Achievements"
        showBack
        onBack={() => navigate('/dashboard')}
      />

      <main className="mx-auto max-w-2xl px-4 py-6">
        {/* Stats */}
        <Card variant="gradient" padding="lg" className="mb-6">
          <CardContent>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-blue-400">{completedAchievements.length}</p>
                <p className="text-xs text-slate-400">Completed</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-purple-400">{inProgressAchievements.length}</p>
                <p className="text-xs text-slate-400">In Progress</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-green-400">
                  {completedAchievements.reduce((sum, a) => sum + a.reward, 0)}
                </p>
                <p className="text-xs text-slate-400">Points Earned</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Tabs tabs={tabs} defaultTab="all" onChange={setActiveTab} variant="pills" />
      </main>
    </div>
  );
};

export default AchievementsPageV2;

