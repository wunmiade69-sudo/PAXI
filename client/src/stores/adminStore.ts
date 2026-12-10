import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AdminAuthResponse } from '@features/admin/types/admin.types';

interface AdminState {
  isAdminMode: boolean;
  adminSession: AdminAuthResponse | null;
  sessionToken: string | null;
  permissions: Record<string, Record<string, boolean>> | null;
  error: string | null;

  setAdminSession: (session: AdminAuthResponse) => void;
  clearAdminSession: () => void;
  hasPermission: (section: string, action: string) => boolean;
  setError: (error: string | null) => void;
}

interface AdminPersistedState {
  isAdminMode: boolean;
  adminSession: AdminAuthResponse | null;
  sessionToken: string | null;
  permissions: Record<string, Record<string, boolean>> | null;
}

export const useAdminStore = create<AdminState>()(
  persist(
    (set, get) => ({
      isAdminMode: false,
      adminSession: null,
      sessionToken: null,
      permissions: null,
      error: null,

  setAdminSession: (session: AdminAuthResponse) => {
    set({
      isAdminMode: true,
      adminSession: session,
      sessionToken: session.sessionToken || null,
      permissions: session.permissions || null,
      error: null,
    });
  },

  clearAdminSession: () => {
    set({
      isAdminMode: false,
      adminSession: null,
      sessionToken: null,
      permissions: null,
      error: null,
    });
  },

  hasPermission: (section: string, action: string): boolean => {
    const state = get();
    if (!state.permissions) return false;
    return state.permissions[section]?.[action] === true;
  },

      setError: (error: string | null) => {
        set({ error });
      },
    }),
    {
      name: 'paxi-admin-storage',
      partialize: (state): AdminPersistedState => ({
        isAdminMode: state.isAdminMode,
        adminSession: state.adminSession,
        sessionToken: state.sessionToken,
        permissions: state.permissions,
      }),
    }
  )
);
