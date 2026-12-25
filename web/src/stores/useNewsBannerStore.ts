import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface NewsBannerStore {
  /** Id of the last news the user closed or opened, null for none. */
  seen: string | null;
  markSeen: (news: string) => void;
}

/**
 * Which news of the nav's "New" banner the user is done with. Shared by the
 * sidebar and the phone's account menu, so a banner closed in one stays closed
 * in the other when the window crosses 768 px. Kept on this device: a news once
 * seen does not come back on reload, the next one does.
 */
const useNewsBannerStore = create<NewsBannerStore>()(
  persist(
    (set) => ({
      seen: null,
      markSeen: (news) => set({ seen: news }),
    }),
    { name: 'talkup.newsBanner' },
  ),
);

export default useNewsBannerStore;
