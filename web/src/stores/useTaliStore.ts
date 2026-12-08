import { create } from 'zustand';

/** The element that opens Tali: focus returns to it when the panel closes. */
export const TALI_TRIGGER_ID = 'tali-open';
/** Tali's panel, named by the trigger's `aria-controls`. */
export const TALI_PANEL_ID = 'tali-panel';

interface TaliStore {
  /** Whether Tali's panel is open */
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

/**
 * Tali's panel state (backlog G2), shared by the nav entry that opens it, the
 * panel itself and the app shell, which pushes the page aside while it is open.
 * Not persisted: Tali starts closed on each visit.
 */
const useTaliStore = create<TaliStore>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((s) => ({ isOpen: !s.isOpen })),
}));

export default useTaliStore;
