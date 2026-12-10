/**
 * Design System Constants
 * Centralized design tokens for consistent styling across the app
 */

export const COLORS = {
  // Primary
  primary: '#3B82F6', // blue-600
  primaryDark: '#1E40AF', // blue-800
  primaryLight: '#60A5FA', // blue-400

  // Success
  success: '#10B981', // emerald-600
  successDark: '#047857', // emerald-700
  successLight: '#34D399', // emerald-400

  // Warning
  warning: '#F59E0B', // amber-600
  warningDark: '#D97706', // amber-700
  warningLight: '#FBBF24', // amber-400

  // Danger
  danger: '#EF4444', // red-600
  dangerDark: '#DC2626', // red-700
  dangerLight: '#F87171', // red-400

  // Neutral
  slate: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
  },

  // VIP/Premium
  vip: '#A855F7', // purple-600
  premium: '#F59E0B', // amber-600
};

export const SPACING = {
  xs: '0.25rem', // 4px
  sm: '0.5rem', // 8px
  md: '1rem', // 16px
  lg: '1.5rem', // 24px
  xl: '2rem', // 32px
  '2xl': '2.5rem', // 40px
  '3xl': '3rem', // 48px
};

export const BORDER_RADIUS = {
  sm: '0.375rem', // 6px
  md: '0.5rem', // 8px
  lg: '0.75rem', // 12px
  xl: '1rem', // 16px
  '2xl': '1.5rem', // 24px
  full: '9999px',
};

export const SHADOWS = {
  sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
  '2xl': '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
};

export const TRANSITIONS = {
  fast: '150ms ease-in-out',
  normal: '200ms ease-in-out',
  slow: '300ms ease-in-out',
};

export const Z_INDEX = {
  dropdown: 1000,
  sticky: 1020,
  fixed: 1030,
  modalBackdrop: 1040,
  modal: 1050,
  popover: 1060,
  tooltip: 1070,
};

export const BREAKPOINTS = {
  xs: '0px',
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
};

export const ANIMATION_DURATIONS = {
  instant: 0,
  fast: 150,
  normal: 200,
  slow: 300,
  slower: 500,
  slowest: 1000,
};
