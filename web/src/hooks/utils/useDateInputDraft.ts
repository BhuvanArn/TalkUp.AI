import { useState } from 'react';

/**
 * What a native date input shows while it is being typed in. Typing the year
 * fires a change per digit (0002, 0020, 0202, 2027): the field must keep those
 * as typed and report only a complete day, never feed a half-typed year back
 * (0002 is read as 1902, which is how "01082027" became 1907). The input stays
 * controlled and mounted, so focus never jumps while typing.
 *
 * @param external - The saved value as `YYYY-MM-DD` (`''` for none). When it
 *   changes (saved, cleared elsewhere), the draft follows it.
 */
export const useDateInputDraft = (external: string) => {
  const [draft, setDraft] = useState(external);
  const [lastExternal, setLastExternal] = useState(external);
  if (external !== lastExternal) {
    setLastExternal(external);
    setDraft(external);
  }
  return [draft, setDraft] as const;
};
