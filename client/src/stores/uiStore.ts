import { create } from 'zustand';

/**
 * PAXI - Example Zustand store (foundation scaffold).
 *
 * This store holds pure UI state only (no business rules, no domain
 * data) and exists to establish the project's Zustand conventions:
 * one small store per concern, actions co-located with state.
 *
 * Feature-specific stores (wallet, mining, tasks, etc.) will live in
 * their respective feature folders under `src/features/*` once those
 * modules are built.
 */
interface UiState {
  isNavOpen: boolean;
  openNav: () => void;
  closeNav: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  isNavOpen: false,
  openNav: () => set({ isNavOpen: true }),
  closeNav: () => set({ isNavOpen: false }),
}));
