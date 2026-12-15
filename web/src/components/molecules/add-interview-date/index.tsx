import { iconMap } from '@/components/atoms/icon/icon-map';
import { Tooltip } from '@/components/atoms/tooltip';
import { MAX_DATE_INPUT } from '@/utils/date-input';
import { dateInputToIso, isCompleteDateInput } from '@/utils/time';
import { useRef } from 'react';

interface AddInterviewDateProps {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  /** Hidden until the enclosing `group` (a table row) is hovered or the
   * button has focus, and never shown on touch screens (no hover there). */
  revealOnHover?: boolean;
  /** Called with the picked day as an ISO string (local midnight). */
  onChange: (interviewAt: string) => void;
}

/**
 * Icon button that sets a missing interview date. A transparent date input
 * covers the calendar icon, so a click opens the native picker (same pattern
 * as InterviewDatePill). The tooltip repeats the name for sighted users only:
 * it is not wired as a description, so screen readers hear it once.
 */
export const AddInterviewDate = ({
  label,
  revealOnHover = false,
  onChange,
}: AddInterviewDateProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const CalendarPlus = iconMap['calendar-plus'];

  // showPicker() must run inside the click gesture; without it, clicking the
  // input still opens the picker.
  const openPicker = () => {
    try {
      inputRef.current?.showPicker?.();
    } catch {
      // The input has focus anyway.
    }
  };

  return (
    <Tooltip content={label} describe={false}>
      {(trigger) => (
        <label
          onClick={openPicker}
          className={`text-text-weakest hover:text-accent hover:bg-accent-weak has-[:focus-visible]:ring-accent relative -ml-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md align-middle has-[:focus-visible]:ring-2 ${
            revealOnHover
              ? 'opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:hidden'
              : ''
          }`}
        >
          <CalendarPlus size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            type="date"
            max={MAX_DATE_INPUT}
            aria-label={label}
            {...trigger}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(event) => {
              if (isCompleteDateInput(event.target.value)) {
                onChange(dateInputToIso(event.target.value));
              }
            }}
          />
        </label>
      )}
    </Tooltip>
  );
};

export default AddInterviewDate;
