import { isCompleteDateInput } from '@/utils/date-input';
import { useState } from 'react';

/**
 * What a native date input shows while it is being typed in. Typing the year
 * fires a change per digit (0002, 0020, 0202, 2027): the field must keep those
 * as typed and report only a complete day, never feed a half-typed year back
 * (0002 is read as 1902, which is how "01082027" became 1907). The input stays
 * controlled and mounted, so focus never jumps while typing.
 *
 * @param external - The saved value as `YYYY-MM-DD` (`''` for none). When it
 *   changes (saved, cleared elsewhere, rolled back), the draft follows it.
 * @returns `draft` and `setDraft` for the input's value and change, and
 *   `revertIncomplete` for its blur: a date left half typed goes back to the
 *   saved one, so the field never shows a date that is not the saved one.
 */
export const useDateInputDraft = (external: string) => {
  const [draft, setDraft] = useState(external);
  const [lastExternal, setLastExternal] = useState(external);
  if (external !== lastExternal) {
    setLastExternal(external);
    setDraft(external);
  }
  const revertIncomplete = () => {
    if (!isCompleteDateInput(draft)) setDraft(external);
  };
  return { draft, setDraft, revertIncomplete };
};
