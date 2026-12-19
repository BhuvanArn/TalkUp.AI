import { create } from 'zustand';

/** The element that opens Tali: focus returns to it when the panel closes. */
export const TALI_TRIGGER_ID = 'tali-open';
/** Tali's panel, named by the trigger's `aria-controls`. */
export const TALI_PANEL_ID = 'tali-panel';
/**
 * Widths where Tali's panel is a column that pushes the page (Tailwind `lg`);
 * narrower, it slides over the page instead.
 */
export const TALI_BESIDE_PAGE_QUERY = '(min-width: 1024px)';

interface TaliStore {
  /** Whether Tali's panel is open */
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /**
   * The conversation on screen; null for a new one, which the server only
   * creates when its first message is sent.
   */
  conversationId: string | null;
  setConversationId: (conversationId: string | null) => void;
  /** What waits in the message field */
  draft: string;
  setDraft: (draft: string) => void;
}

/**
 * Tali's panel state (backlog G2), shared by the nav entry that opens it, the
 * panel itself and the app shell, which pushes the page aside while it is open.
 * The messages live in TanStack Query (`['tali', 'conversation', id]`), not
 * here. Not persisted: Tali starts closed, on a new conversation, on each visit.
 */
const useTaliStore = create<TaliStore>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((s) => ({ isOpen: !s.isOpen })),
  conversationId: null,
  setConversationId: (conversationId) => set({ conversationId }),
  draft: '',
  setDraft: (draft) => set({ draft }),
}));

export default useTaliStore;
