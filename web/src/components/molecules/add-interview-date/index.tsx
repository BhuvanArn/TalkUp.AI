import { iconMap } from '@/components/atoms/icon/icon-map';
import { Tooltip } from '@/components/atoms/tooltip';
import { DatePickerPanel } from '@/components/molecules/date-field';
import { cn } from '@/utils/cn';
import { dateInputToIso } from '@/utils/date-input';
import { useRef, useState } from 'react';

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
 * Icon button that sets a missing interview date. It opens the date panel
 * (a typed field above a calendar, see DateField). The tooltip repeats the
 * name for sighted users only: it is not wired as a description, so screen
 * readers hear it once.
 */
export const AddInterviewDate = ({
  label,
  revealOnHover = false,
  onChange,
}: AddInterviewDateProps) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const CalendarPlus = iconMap['calendar-plus'];

  return (
    <>
      <Tooltip content={label} describe={false}>
        {(trigger) => (
          <button
            ref={buttonRef}
            type="button"
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={open}
            {...trigger}
            onClick={() => setOpen((was) => !was)}
            className={cn(
              'text-text-weakest hover:text-accent hover:bg-accent-weak -ml-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md align-middle focus-ring',
              revealOnHover &&
                !open &&
                'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden',
            )}
          >
            <CalendarPlus size={16} aria-hidden="true" />
          </button>
        )}
      </Tooltip>
      {open && (
        <DatePickerPanel
          anchorRef={buttonRef}
          label={label}
          value=""
          onChange={(day) => {
            if (day) onChange(dateInputToIso(day));
          }}
          onClose={(returnFocus) => {
            setOpen(false);
            if (returnFocus) buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
};

export default AddInterviewDate;
