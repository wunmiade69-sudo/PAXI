import type { BootstrapResource, UserBootstrapData } from '../types/bootstrap.types';

// Only bootstrap-backed consumers need this gate. Screens with independent
// reads retain their existing loading/error handling and remain navigable.
const dashboard: readonly BootstrapResource[] = [
  'wallet', 'xp', 'vip', 'season', 'miningSession', 'checkinToday', 'dailyTasks', 'adEvents',
];
const dependencies: Record<string, readonly BootstrapResource[]> = {
  '/': dashboard,
  '/dashboard': dashboard,
  '/profile': ['wallet', 'xp', 'vip', 'season', 'checkinToday'],
  '/rewards': ['wallet', 'vip', 'xp'],
  '/wallet': ['wallet'],
  '/marketplace': ['wallet'],
  '/vip': ['wallet'],
  '/spin-wheel': ['wallet'],
  '/lucky-draw': ['wallet'],
  '/mining': ['vip'],
  '/guilds': ['season'],
  '/debug/status': [...dashboard, 'inventory'],
};

export function unavailablePageResources(pathname: string, bootstrap: UserBootstrapData | null | undefined): BootstrapResource[] {
  const path = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const required = dependencies[path] ?? [];
  return (bootstrap?.unavailableResources ?? []).filter((resource) => required.includes(resource));
}
