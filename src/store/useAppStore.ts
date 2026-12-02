import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAuraStorage, createStoreRehydrateHandler } from '../storage/storageRegistry';

export type Tab =
  | 'dashboard'
  | 'focus'
  | 'projects'
  | 'tasks'
  | 'notes'
  | 'habits'
  | 'journal'
  | 'statistics'
  | 'settings';

interface AppState {
  activeTab: Tab;
  isFocusModeActive: boolean;
  userName: string;
  avatar: string | null; // Base64 or URL
  _hasHydrated: boolean;
  setActiveTab: (tab: Tab) => void;
  setFocusMode: (active: boolean) => void;
  setUserName: (name: string) => void;
  setAvatar: (avatar: string | null) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      activeTab: 'dashboard',
      isFocusModeActive: false,
      userName: 'User',
      avatar: null,
      _hasHydrated: false,
      setActiveTab: (tab) => set({ activeTab: tab }),
      setFocusMode: (active) => set({ isFocusModeActive: active }),
      setUserName: (userName) => set({ userName }),
      setAvatar: (avatar) => set({ avatar }),
    }),
    {
      name: 'app-storage-v2',
      storage: createAuraStorage(),
      skipHydration: true,
      partialize: (state) => ({ activeTab: state.activeTab, userName: state.userName, avatar: state.avatar }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...(persistedState as Partial<AppState>),
        _hasHydrated: true,
      }),
      onRehydrateStorage: createStoreRehydrateHandler('useAppStore', 'app-storage-v2'),
    }
  )
);
