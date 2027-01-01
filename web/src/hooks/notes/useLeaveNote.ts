import type { SaveStatusType } from '@/components/molecules/save-status';
import { type RefObject, useEffect, useRef, useState } from 'react';

/** Longer than that, the network is stuck: say it rather than do nothing. */
const LONGEST_WAIT_MS = 4000;
/** Sooner, it is the same gesture (a double click), not an answer to it. */
const TIME_TO_READ_MS = 1000;

interface LeaveNoteOptions {
  saveStatus: SaveStatusType;
  hasUnsavedChanges: RefObject<boolean>;
  saveNow: () => Promise<boolean>;
  isEditingTitle: boolean;
  /** The title field holds a title that is not stored. */
  isTitleChanged: boolean;
  saveTitle: () => Promise<boolean>;
  /** Not gone elsewhere, nor busy with something else, during the save. */
  isStillLeaving: () => boolean;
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
  isTitleChanged,
  saveTitle,
  isStillLeaving,
  onLeave,
}: LeaveNoteOptions) => {
  const [isHeld, setIsHeld] = useState(false);
  const heldAt = useRef(0);
  const isWaiting = useRef(false);
  const title = useRef({ isEditingTitle, isTitleChanged });
  title.current = { isEditingTitle, isTitleChanged };
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const isStored = saveStatus === 'saved' && !isTitleChanged;
  useEffect(() => {
    if (isStored) setIsHeld(false);
  }, [isStored]);

  const mustSave = () => hasUnsavedChanges.current || isTitleChanged;

  const save = async () => {
    // The text last: it can still be typed while the title is saved.
    const isTitleSaved = !isTitleChanged || (await saveTitle());
    return (await saveNow()) && isTitleSaved;
  };

  const leave = async () => {
    if (isWaiting.current) return;
    if (isHeld) {
      if (Date.now() - heldAt.current < TIME_TO_READ_MS) return;
    } else if (mustSave()) {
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
      if (!isMounted.current || !isStillLeaving()) return;
      // Started on the title meanwhile: they are not leaving any more.
      if (title.current.isEditingTitle && !isEditingTitle) return;
      if (title.current.isTitleChanged && !isTitleChanged) return;
      if (!isSaved) {
        heldAt.current = Date.now();
        setIsHeld(true);
        return;
      }
    }
    onLeave();
  };

  return { leave, mustSave, isHeld };
};
