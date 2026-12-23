import type { SaveStatusType } from '@/components/molecules/save-status';
import { type RefObject, useEffect, useRef, useState } from 'react';

/** Longer than that, the network is stuck: say it rather than do nothing. */
const LONGEST_WAIT_MS = 4000;

interface LeaveNoteOptions {
  saveStatus: SaveStatusType;
  hasUnsavedChanges: RefObject<boolean>;
  saveNow: () => Promise<boolean>;
  isEditingTitle: boolean;
  /** The save of the title in flight, if any. */
  titleSave: RefObject<Promise<boolean> | null>;
  onLeave: () => void;
}

/**
 * Leaves the note once what was typed is stored, so that the list shows it.
 * When it cannot be stored, the person stays and is told; asking again leaves.
 */
export const useLeaveNote = ({
  saveStatus,
  hasUnsavedChanges,
  saveNow,
  isEditingTitle,
  titleSave,
  onLeave,
}: LeaveNoteOptions) => {
  const [isHeld, setIsHeld] = useState(false);
  const isWaiting = useRef(false);
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const isStored = saveStatus === 'saved' && !isEditingTitle;
  useEffect(() => {
    if (isStored) setIsHeld(false);
  }, [isStored]);

  const mustSave = () => hasUnsavedChanges.current || !!titleSave.current;

  const save = async () => {
    const title = (await titleSave.current) ?? true;
    const content = !hasUnsavedChanges.current || (await saveNow());
    return title && content;
  };

  const leave = async () => {
    if (isWaiting.current) return;
    if (!isHeld && mustSave()) {
      isWaiting.current = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const isSaved = await Promise.race([
        save(),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), LONGEST_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
      isWaiting.current = false;
      // Gone elsewhere meanwhile: do not pull them back to the list.
      if (!isMounted.current) return;
      if (!isSaved) {
        setIsHeld(true);
        return;
      }
    }
    onLeave();
  };

  return { leave, mustSave, isHeld };
};
