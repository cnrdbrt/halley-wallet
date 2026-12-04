// UI-only state (HALLEY-SPEC §7.2: Zustand for UI, TanStack Query for server state).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AccentId, ThemeId } from '@halley/shared';

interface UiState {
  auth: 'unknown' | 'in' | 'out';
  activeAccountId: string | null;
  accountsOpen: boolean;
  homeTab: 'tokens' | 'activity';
  toast: string;
  /** Mirrors of /me prefs so signed-out screens keep the user's look. */
  theme: ThemeId;
  accent: AccentId;
  lastHandle: string;
  lastTelegramUsername: string;
  setAuth(a: 'in' | 'out'): void;
  setActiveAccount(id: string | null): void;
  setAccountsOpen(open: boolean): void;
  setHomeTab(tab: 'tokens' | 'activity'): void;
  setLook(theme: ThemeId, accent: AccentId): void;
  remember(p: { lastHandle?: string; lastTelegramUsername?: string }): void;
  flash(text: string): void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      auth: 'unknown',
      activeAccountId: null,
      accountsOpen: false,
      homeTab: 'activity',
      toast: '',
      theme: 'light',
      accent: 'blue',
      lastHandle: '',
      lastTelegramUsername: '',
      setAuth: (auth) => set({ auth, accountsOpen: false }),
      setActiveAccount: (activeAccountId) => set({ activeAccountId }),
      setAccountsOpen: (accountsOpen) => set({ accountsOpen }),
      setHomeTab: (homeTab) => set({ homeTab }),
      setLook: (theme, accent) => set({ theme, accent }),
      remember: (p) => set(p),
      flash: (toast) => {
        set({ toast });
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => set({ toast: '' }), 1400);
      },
    }),
    {
      name: 'halley.ui',
      partialize: (s) => ({
        activeAccountId: s.activeAccountId, theme: s.theme, accent: s.accent,
        lastHandle: s.lastHandle, lastTelegramUsername: s.lastTelegramUsername,
      }),
    },
  ),
);

export const flash = (text: string) => useUi.getState().flash(text);
