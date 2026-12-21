import { create } from 'zustand';

interface NewsBannerStore {
  dismissed: boolean;
  dismiss: () => void;
}

/**
 * Whether the user closed the nav's "New" banner. Shared by the sidebar and the
 * phone's account menu, so a banner closed in one stays closed in the other
 * when the window crosses 768 px. Not persisted: it comes back on reload, as
 * before (backlog M1).
 */
const useNewsBannerStore = create<NewsBannerStore>((set) => ({
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

export default useNewsBannerStore;
