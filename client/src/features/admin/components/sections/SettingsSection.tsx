import { useState, useEffect } from 'react';
import { Card, CardContent, Button, Input, Badge } from '@/shared/components/ui';
import { GlobalSettingsService } from '../../services/globalSettingsService';
import type { GlobalSetting } from '../../services/globalSettingsService';
import { configService } from '@/lib/config/configService';
import { useAdminStore } from '@stores/adminStore';

export default function SettingsSection() {
  const canEdit = useAdminStore((state) => state.hasPermission('settings', 'edit'));
  const [settings, setSettings] = useState<GlobalSetting[]>([]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, any>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    void loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const allSettings = await GlobalSettingsService.getSettings();
      setSettings(allSettings);
      const serviceError = GlobalSettingsService.getLastError();
      setLoadFailed(Boolean(serviceError));
      if (serviceError) setErrorMessage(serviceError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = (setting: GlobalSetting) => {
    if (!canEdit || isLoading || loadFailed) return;
    setEditingKey(setting.key);
    setEditValues({ ...(settings.find((row) => row.key === setting.key)?.value ?? setting.value) });
  };

  const handleValueChange = (key: string, value: any) => {
    setEditValues(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async (key: string) => {
    if (!canEdit) return;
    setIsSaving(true);
    setSuccessMessage('');
    setErrorMessage('');

    const result = await GlobalSettingsService.updateSetting(key, editValues);

    if (result) {
      setSuccessMessage(`"${key}" saved successfully`);
      setEditingKey(null);
      await loadSettings();
      setTimeout(() => setSuccessMessage(''), 3000);
    } else {
      setErrorMessage(GlobalSettingsService.getLastError() || 'The setting was not saved. Please try again.');
    }

    setIsSaving(false);
  };

  const handleFeatureToggle = async (key: string, enabled: boolean) => {
    if (!canEdit) return;
    setIsSaving(true);
    setSuccessMessage('');
    setErrorMessage('');
    const result = await GlobalSettingsService.updateSetting(key, { enabled });
    if (result) {
      setSuccessMessage(`"${key}" is now ${enabled ? 'on' : 'off'}.`);
      await loadSettings();
      setTimeout(() => setSuccessMessage(''), 3000);
    } else {
      setErrorMessage(GlobalSettingsService.getLastError() || 'The feature status was not saved. Please try again.');
    }
    setIsSaving(false);
  };

  const handleCancel = () => {
    setEditingKey(null);
    setEditValues({});
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-white">Settings</h3>

      {successMessage && (
        <div className="rounded-lg bg-green-900/30 border border-green-700/50 p-3">
          <p className="text-sm text-green-300">{successMessage}</p>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-700/50 bg-red-950/35 p-3">
          <p className="text-sm text-red-200">{errorMessage}</p>
        </div>
      )}

      {isLoading && <p className="text-sm text-mist">Loading administrator settings…</p>}
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}

      <fieldset disabled={!canEdit || isLoading || loadFailed} className="space-y-6">

      {/* Feature Flags */}
      <div className="space-y-4">
        <h4 className="font-semibold text-paper">Feature Flags</h4>
        <p className="text-xs text-mist">Saved client configuration only; these legacy preferences are not server-side kill switches. Use Emergency Controls for supported system pause flags.</p>

        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            {[
              { key: 'feature_referral_system', label: 'Referral System' },
              { key: 'feature_vip_tiers', label: 'VIP Tiers' },
              { key: 'feature_marketplace', label: 'Marketplace' },
              { key: 'feature_achievements', label: 'Achievements' },
              { key: 'feature_notifications', label: 'Notifications' },
            ].map(({ key, label }) => {
              const setting = settings.find(s => s.key === key);
              const isKnown = typeof setting?.value?.enabled === 'boolean';
              const isEnabled = setting?.value?.enabled === true;
              return (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-sm text-paper">{label}</span>
                  <div className="flex items-center gap-3">
                    <Badge variant={!isKnown ? 'warning' : isEnabled ? 'success' : 'danger'} size="sm">
                      {!isKnown ? 'Not configured' : isEnabled ? 'On' : 'Off'}
                    </Badge>
                    <button
                      onClick={() => void handleFeatureToggle(key, !isEnabled)}
                      role="switch"
                      aria-label={label}
                      aria-checked={isEnabled}
                      disabled={isSaving || isLoading}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isEnabled ? 'bg-green-500' : 'bg-slate-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                          isEnabled ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Wallet Addresses Section */}
      <div className="space-y-4">
        <h4 className="font-semibold text-paper">Wallet Addresses</h4>

        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div>
              <p className="font-medium text-paper">USDT Deposit Recipient</p>
              <p className="mt-1 text-xs leading-5 text-mist">BSC/BEP-20 deposit configuration is server-managed through BSC_DEPOSIT_ADDRESS, BSC_USDT_CONTRACT, BSC_CHAIN_ID, BSC_RPC_URL, BSCSCAN_API_KEY, and BSC_CONFIRMATIONS_REQUIRED. It cannot be changed from this dashboard.</p>
              <p className="mt-2 text-xs font-medium text-gold">Legacy wallet_usdt_address data is retained for history but is not used for display or verification.</p>
            </div>
          </CardContent>
        </Card>

        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">PAXI Token Address</p>
                <p className="text-xs text-mist">BEP-20 PAXI token contract</p>
              </div>
              {editingKey !== 'wallet_paxi_address' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '2',
                    key: 'wallet_paxi_address',
                    value: { address: configService.get('paxiDepositAddress') },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>

            {editingKey === 'wallet_paxi_address' ? (
              <div className="space-y-3">
                <Input
                  label="PAXI Address"
                  value={editValues.address || ''}
                  onChange={(e) => handleValueChange('address', e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('wallet_paxi_address')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm font-mono text-mist break-all">
                {settings.find(s => s.key === 'wallet_paxi_address')?.value?.address || configService.get('paxiDepositAddress') || 'Not set'}
              </p>
            )}
          </CardContent>
        </Card>

        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">Treasury Address</p>
                <p className="text-xs text-mist">Multi-sig treasury for fund management</p>
              </div>
              {editingKey !== 'treasury_address' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '3',
                    key: 'treasury_address',
                    value: { address: configService.get('treasuryAddress') },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>

            {editingKey === 'treasury_address' ? (
              <div className="space-y-3">
                <Input
                  label="Treasury Address"
                  value={editValues.address || ''}
                  onChange={(e) => handleValueChange('address', e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('treasury_address')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm font-mono text-mist break-all">
                {settings.find(s => s.key === 'treasury_address')?.value?.address || configService.get('treasuryAddress') || 'Not set'}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Game Configuration Section */}
      <div className="space-y-4">
        <h4 className="font-semibold text-paper">Game Configuration</h4>
        <p className="text-xs text-mist">Legacy client preferences. Mining rewards, spin charges, and Lucky Draw purchases use their dedicated server configuration sections; saving these rows does not override those financial rules.</p>
        
        {/* Spin Wheel Costs */}
        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">Spin Wheel Costs</p>
                <p className="text-xs text-mist">Points and tokens required per spin</p>
              </div>
              {editingKey !== 'spin_wheel_costs' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '4',
                    key: 'spin_wheel_costs',
                    value: {
                      points: configService.get('spinWheelCostPoints'),
                      tokens: configService.get('spinWheelCostTokens'),
                    },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>
            
            {editingKey === 'spin_wheel_costs' ? (
              <div className="space-y-3">
                <Input
                  label="Cost in Points"
                  type="number"
                  value={editValues.points ?? ''}
                  onChange={(e) => handleValueChange('points', parseInt(e.target.value))}
                />
                <Input
                  label="Cost in Tokens"
                  type="number"
                  value={editValues.tokens ?? ''}
                  onChange={(e) => handleValueChange('tokens', parseFloat(e.target.value))}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('spin_wheel_costs')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-mist">
                Points: {settings.find(s => s.key === 'spin_wheel_costs')?.value?.points ?? 'Not configured'} |
                Tokens: {settings.find(s => s.key === 'spin_wheel_costs')?.value?.tokens ?? 'Not configured'}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Mystery Box Costs */}
        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">Mystery Box Costs</p>
                <p className="text-xs text-mist">Points required to open a mystery box</p>
              </div>
              {editingKey !== 'mystery_box_costs' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '5',
                    key: 'mystery_box_costs',
                    value: { points: configService.get('mysteryBoxCostPoints') },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>
            
            {editingKey === 'mystery_box_costs' ? (
              <div className="space-y-3">
                <Input
                  label="Cost in Points"
                  type="number"
                  value={editValues.points ?? ''}
                  onChange={(e) => handleValueChange('points', parseInt(e.target.value))}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('mystery_box_costs')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-mist">
                Points: {settings.find(s => s.key === 'mystery_box_costs')?.value?.points ?? 'Not configured'}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Lucky Draw Costs - NEW */}
        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">Lucky Draw Costs</p>
                <p className="text-xs text-mist">Points required per lucky draw ticket</p>
              </div>
              {editingKey !== 'lucky_draw_costs' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '6',
                    key: 'lucky_draw_costs',
                    value: { cost: configService.get('luckyDrawCostPoints') },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>
            
            {editingKey === 'lucky_draw_costs' ? (
              <div className="space-y-3">
                <Input
                  label="Cost per Ticket (Points)"
                  type="number"
                  value={editValues.cost ?? ''}
                  onChange={(e) => handleValueChange('cost', parseInt(e.target.value))}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('lucky_draw_costs')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-mist">
                Cost per Ticket: {settings.find(s => s.key === 'lucky_draw_costs')?.value?.cost ?? 'Not configured'} PTS
              </p>
            )}
          </CardContent>
        </Card>

        {/* Mining Rate */}
        <Card variant="default" padding="md">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-paper">Mining Base Rate</p>
                <p className="text-xs text-mist">Points earned per minute during mining</p>
              </div>
              {editingKey !== 'mining_base_rate' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEdit({
                    id: '7',
                    key: 'mining_base_rate',
                    value: { rate: configService.get('miningBaseRate') },
                    description: '',
                    updatedAt: '',
                    updatedBy: null,
                  })}
                >
                  Edit
                </Button>
              )}
            </div>
            
            {editingKey === 'mining_base_rate' ? (
              <div className="space-y-3">
                <Input
                  label="Rate (PTS/min)"
                  type="number"
                  value={editValues.rate ?? ''}
                  onChange={(e) => handleValueChange('rate', parseFloat(e.target.value))}
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    isLoading={isSaving}
                    onClick={() => handleSave('mining_base_rate')}
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" fullWidth onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-mist">
                Rate: {settings.find(s => s.key === 'mining_base_rate')?.value?.rate ?? 'Not configured'} PTS/min
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      </fieldset>
    </div>
  );
}
