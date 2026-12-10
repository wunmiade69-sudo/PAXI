import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserBootstrapData } from '@/features/auth/types/bootstrap.types';
import type { Wallet } from '@/features/wallet/types/wallet.types';
import { useAuthStore } from './authStore';

const api = vi.hoisted(() => ({
  wallet: vi.fn(),
  bootstrap: vi.fn(),
  getSession: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock('@lib/supabase/supabaseClient', () => ({ supabase: { auth: { getSession: api.getSession } } }));
vi.mock('@features/auth/services/telegramAuthService', () => ({
  signInWithTelegram: api.signIn,
  TelegramAuthError: class extends Error {},
}));
vi.mock('@features/wallet/services/walletService', () => ({ getMyWallet: api.wallet }));
vi.mock('@features/auth/services/bootstrapService', () => ({ loadUserBootstrapData: api.bootstrap }));
vi.mock('@features/admin/services/globalSettingsService', () => ({
  GlobalSettingsService: { syncAllToConfig: vi.fn() },
}));
vi.mock('@lib/telegram/telegramClient', () => ({
  getTelegramInitDataRaw: () => '',
  isTelegramMiniAppContext: () => false,
  haptics: { notification: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

const wallet = (userId: string, balance = '12'): Wallet => ({
  id: `wallet-${userId}`, userId, balancePoints: balance,
  balanceTokens: '0', balanceUsdt: '0', updatedAt: '2026-12-03T00:00:00Z',
});
// Only fields read by this store are required; this is not a bootstrap parser test.
const bootstrap = (userId: string, balance = '12') => ({
  profile: { id: userId }, wallet: wallet(userId, balance),
}) as UserBootstrapData;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getSession.mockResolvedValue({ data: { session: {} } });
  api.signIn.mockResolvedValue(null);
  api.wallet.mockResolvedValue(wallet('account-a', '25'));
  api.bootstrap.mockResolvedValue(bootstrap('account-a', '25'));
  useAuthStore.setState({
    status: 'authenticated', bootstrap: bootstrap('account-a'),
    sessionId: null, isAdmin: false, error: null,
  });
});

describe('actual authentication-store refresh lifecycle (offline transports)', () => {
  it('does not replace a new account wallet with a late previous-account response', async () => {
    const response = deferred<Wallet>();
    api.wallet.mockReturnValueOnce(response.promise);
    const refresh = useAuthStore.getState().refreshWallet();
    await vi.waitFor(() => expect(api.wallet).toHaveBeenCalledTimes(1));
    api.bootstrap.mockResolvedValueOnce(bootstrap('account-b', '50'));
    await useAuthStore.getState().authenticate();
    response.resolve(wallet('account-a', '999'));
    await refresh;
    expect(useAuthStore.getState().bootstrap?.profile.id).toBe('account-b');
    expect(useAuthStore.getState().bootstrap?.wallet).toEqual(wallet('account-b', '50'));
  });

  it('does not restore a previous bootstrap after a subsequent authentication finishes', async () => {
    const response = deferred<UserBootstrapData>();
    api.bootstrap.mockReturnValueOnce(response.promise);
    const refresh = useAuthStore.getState().refreshBootstrap();
    await vi.waitFor(() => expect(api.bootstrap).toHaveBeenCalledTimes(1));
    api.bootstrap.mockResolvedValueOnce(bootstrap('account-b', '50'));
    await useAuthStore.getState().authenticate();
    response.resolve(bootstrap('account-a', '999'));
    expect(await refresh).toBeNull();
    expect(useAuthStore.getState().bootstrap?.profile.id).toBe('account-b');
    expect(useAuthStore.getState().bootstrap?.wallet).toEqual(wallet('account-b', '50'));
  });

  it('ignores a response crossing reauthentication even for the same account', async () => {
    const response = deferred<Wallet>();
    api.wallet.mockReturnValueOnce(response.promise);
    const refresh = useAuthStore.getState().refreshWallet();
    await vi.waitFor(() => expect(api.wallet).toHaveBeenCalledTimes(1));
    api.bootstrap.mockResolvedValueOnce(bootstrap('account-a', '50'));
    await useAuthStore.getState().authenticate();
    response.resolve(wallet('account-a', '1'));
    await refresh;
    expect(useAuthStore.getState().bootstrap?.wallet.balancePoints).toBe('50');
  });

  it('still refreshes a wallet for the unchanged authenticated account', async () => {
    await useAuthStore.getState().refreshWallet();
    expect(useAuthStore.getState().bootstrap?.wallet.balancePoints).toBe('25');
  });

  it('clears only the wallet-unavailable marker after an owner-confirmed wallet refresh', async () => {
    useAuthStore.setState({ bootstrap: { ...bootstrap('account-a'), unavailableResources: ['wallet', 'xp'] } });
    await useAuthStore.getState().refreshWallet();
    expect(useAuthStore.getState().bootstrap?.unavailableResources).toEqual(['xp']);
  });

  it('retains the wallet-unavailable marker for a foreign wallet response', async () => {
    useAuthStore.setState({ bootstrap: { ...bootstrap('account-a'), unavailableResources: ['wallet'] } });
    api.wallet.mockResolvedValueOnce(wallet('account-b'));
    await useAuthStore.getState().refreshWallet();
    expect(useAuthStore.getState().bootstrap?.unavailableResources).toEqual(['wallet']);
  });

  it('still refreshes the bootstrap for the unchanged authenticated account', async () => {
    const result = await useAuthStore.getState().refreshBootstrap();
    expect(result?.profile.id).toBe('account-a');
    expect(useAuthStore.getState().bootstrap?.wallet.balancePoints).toBe('25');
  });

  it('does not apply a wallet response belonging to a different profile', async () => {
    api.wallet.mockResolvedValueOnce(wallet('account-b', '999'));
    await useAuthStore.getState().refreshWallet();
    expect(useAuthStore.getState().bootstrap?.wallet).toEqual(wallet('account-a'));
  });

  it('does not apply a bootstrap response belonging to a different profile', async () => {
    api.bootstrap.mockResolvedValueOnce(bootstrap('account-b', '999'));
    expect(await useAuthStore.getState().refreshBootstrap()).toBeNull();
    expect(useAuthStore.getState().bootstrap?.profile.id).toBe('account-a');
    expect(useAuthStore.getState().bootstrap?.wallet).toEqual(wallet('account-a', '25'));
  });

  it('does not restore a wallet after authentication is lost', async () => {
    const response = deferred<Wallet>();
    api.wallet.mockReturnValueOnce(response.promise);
    const refresh = useAuthStore.getState().refreshWallet();
    await vi.waitFor(() => expect(api.wallet).toHaveBeenCalledTimes(1));
    useAuthStore.setState({ status: 'error', bootstrap: null });
    response.resolve(wallet('account-a', '999'));
    await refresh;
    expect(useAuthStore.getState().bootstrap).toBeNull();
  });

  it('does not request account data while unauthenticated', async () => {
    useAuthStore.setState({ status: 'idle', bootstrap: null });
    await useAuthStore.getState().refreshWallet();
    expect(await useAuthStore.getState().refreshBootstrap()).toBeNull();
    expect(api.wallet).not.toHaveBeenCalled();
    expect(api.bootstrap).not.toHaveBeenCalled();
  });
});
