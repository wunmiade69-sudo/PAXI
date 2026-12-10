import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, Tabs, type TabItem } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { GlobalSettingsService, type GlobalSetting } from '../services/globalSettingsService';
import { useAdminStore } from '@stores/adminStore';

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [_activeTab, setActiveTab] = useState('overview');
  const [settings, setSettings] = useState<GlobalSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const { sessionToken, clearAdminSession } = useAdminStore();

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const fetched = await GlobalSettingsService.getSettings();
        setSettings(fetched);
      } catch (err) {
        console.error('Failed to load admin settings:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleUpdateSetting = async (key: string, currentValue: Record<string, any>) => {
    haptics.selection();
    const newValue = prompt(`Update value for ${key} (JSON format):`, JSON.stringify(currentValue));
    if (!newValue) return;
    try {
      const parsed = JSON.parse(newValue);
      const updated = await GlobalSettingsService.updateSetting(key, parsed);
      if (updated) {
        setStatusMessage(`Successfully updated ${key}`);
        setSettings(await GlobalSettingsService.getSettings());
      } else {
        setStatusMessage(`Failed to update ${key}`);
      }
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message || 'Invalid JSON'}`);
    }
  };

  const tabs: TabItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: '📊',
      content: (
        <div className="space-y-4">
          <Card variant="gradient" padding="lg">
            <CardContent className="space-y-3">
              <h3 className="font-semibold text-white">Live System Status</h3>
              <p className="text-sm text-slate-300">
                Connected to Supabase Paxi Season 0 backend. Authentication verified via secure admin session token.
              </p>
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-700">
                  <p className="text-xs text-slate-400">Loaded Config Keys</p>
                  <p className="text-2xl font-bold text-blue-400">{settings.length}</p>
                </div>
                <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-700">
                  <p className="text-xs text-slate-400">Admin Session</p>
                  <p className="text-sm font-semibold text-green-400 truncate">{sessionToken ? 'Active (Secured)' : 'Fallback'}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      id: 'settings',
      label: 'Global Config',
      icon: '⚙️',
      content: (
        <div className="space-y-4">
          <Card variant="default" padding="lg">
            <CardContent className="space-y-3">
              <h3 className="font-semibold text-white mb-2">Supabase Global Settings</h3>
              {statusMessage && (
                <div className="p-3 bg-blue-900/40 border border-blue-600 rounded-lg text-sm text-blue-200">
                  {statusMessage}
                </div>
              )}
              {loading ? (
                <p className="text-sm text-slate-400">Loading settings from database...</p>
              ) : settings.length === 0 ? (
                <p className="text-sm text-slate-400">No global settings found in Supabase.</p>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {settings.map((s) => (
                    <div key={s.id} className="p-3 bg-slate-800/80 rounded-lg border border-slate-700 flex items-center justify-between">
                      <div>
                        <p className="font-mono text-sm text-blue-300">{s.key}</p>
                        <p className="text-xs text-slate-400 truncate max-w-[200px]">{JSON.stringify(s.value)}</p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleUpdateSetting(s.key, s.value)}
                      >
                        Edit
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 pb-24">
      <TopHeader
        title="Admin Dashboard"
        showBack
        onBack={() => {
          haptics.selection();
          navigate('/profile');
        }}
        rightAction={{
          icon: (
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          ),
          onClick: () => {
            haptics.selection();
            clearAdminSession();
            navigate('/auth');
          },
          label: 'Logout',
        }}
      />

      <main className="mx-auto max-w-2xl px-4 py-6">
        <Card variant="gradient" padding="md" className="mb-6">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-400">Administrator</p>
              <p className="text-lg font-bold text-white">ID: 7416266174 (Platinum VIP)</p>
            </div>
            <span className="text-3xl">👑</span>
          </CardContent>
        </Card>

        <Tabs tabs={tabs} defaultTab="overview" onChange={setActiveTab} variant="pills" />
      </main>
    </div>
  );
};

export default AdminDashboardPage;
