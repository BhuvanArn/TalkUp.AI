import { create } from 'zustand';

/** The one action a page lends the phone's tab bar. */
export interface TabBarAction {
  /** Route the action leads to. */
  to: string;
  /** Visible label, already translated. */
  label: string;
}

interface TabBarActionStore {
  action: TabBarAction | null;
  setAction: (action: TabBarAction | null) => void;
}

/**
 * The page's main action, lent to the phone's tab bar (pistes m1-mobile-bis,
 * B): the bar shows it astride its top edge, under the thumb. The page sets it
 * while it is on screen and clears it when it leaves. Not persisted.
 */
const useTabBarActionStore = create<TabBarActionStore>((set) => ({
  action: null,
  setAction: (action) => set({ action }),
}));

export default useTabBarActionStore;
