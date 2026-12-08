import { create } from 'zustand';

/** The element that opens Tali: focus returns to it when the panel closes. */
export const TALI_TRIGGER_ID = 'tali-open';
/** Tali's panel, named by the trigger's `aria-controls`. */
export const TALI_PANEL_ID = 'tali-panel';

interface TaliStore {
  /** Whether Tali's panel is open */
  isOpen: boolean;
  /**
   * Whether the panel is mounted on this screen. The nav only offers
   * "Ask Tali" when it is: the authenticated 404 shell has no panel.
   */
  isAvailable: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setAvailable: (available: boolean) => void;
}

/**
 * Tali's panel state (backlog G2), shared by the nav entry that opens it, the
 * panel itself and the app shell, which pushes the page aside while it is open.
 * Not persisted: Tali starts closed on each visit.
 */
const useTaliStore = create<TaliStore>((set) => ({
  isOpen: false,
  isAvailable: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((s) => ({ isOpen: !s.isOpen })),
  setAvailable: (isAvailable) =>
    set(isAvailable ? { isAvailable } : { isAvailable, isOpen: false }),
}));

export default useTaliStore;
