import { Icon } from '@/components/atoms/icon';
import { cn } from '@/utils/cn';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export interface TimeComboBoxProps {
  value: string;
  onChange: (val: string) => void;
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

const MINUTES_IN_DAY = 24 * 60;
const STEP_MINUTES = 15;
const OPTION_COUNT = MINUTES_IN_DAY / STEP_MINUTES;
const LAST_OPTION = OPTION_COUNT - 1;
/** PageUp / PageDown move by one hour. */
const PAGE_OPTIONS = 60 / STEP_MINUTES;

const formatMinutes = (minutes: number): string => {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

const TIME_OPTIONS = Array.from({ length: OPTION_COUNT }, (_, index) =>
  formatMinutes(index * STEP_MINUTES),
);

/**
 * Reads what the user typed as minutes since midnight, any minute allowed
 * (an interview can start at 14:10). "1430" → 14:30, "930" → 09:30,
 * "9" → 09:00; out-of-range parts are clamped. Null when nothing usable.
 */
const parseTypedMinutes = (rawValue: string): number | null => {
  const compact = rawValue.replace(/\s+/g, '');
  if (!compact) {
    return null;
  }

  let hour: number;
  let minute: number;

  if (compact.includes(':')) {
    const [rawHour = '', rawMinute = ''] = compact.split(':');
    hour = Number.parseInt(rawHour, 10);
    minute = rawMinute ? Number.parseInt(rawMinute, 10) : 0;
  } else {
    const digits = compact.replace(/\D/g, '');

    if (!digits) {
      return null;
    }

    if (digits.length <= 2) {
      hour = Number.parseInt(digits, 10);
      minute = 0;
    } else if (digits.length === 3) {
      hour = Number.parseInt(digits.slice(0, 1), 10);
      minute = Number.parseInt(digits.slice(1), 10);
    } else {
      hour = Number.parseInt(digits.slice(0, 2), 10);
      minute = Number.parseInt(digits.slice(2, 4), 10);
    }
  }

  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    return null;
  }

  return (
    Math.min(Math.max(hour, 0), 23) * 60 + Math.min(Math.max(minute, 0), 59)
  );
};

/** The quarter-hour option closest to a time, used to place the list. */
const nearestOptionIndex = (minutes: number): number =>
  Math.min(Math.round(minutes / STEP_MINUTES), LAST_OPTION);

/**
 * The option an arrow lands on first from a time between quarters: the next
 * quarter going down the list (later), the previous one going up (earlier).
 */
const directedOptionIndex = (minutes: number, direction: 1 | -1): number =>
  direction === 1
    ? Math.min(Math.ceil(minutes / STEP_MINUTES), LAST_OPTION)
    : Math.floor(minutes / STEP_MINUTES);

/**
 * Time field: type a time freely, or pick a quarter hour from the list.
 *
 * Follows the WAI-ARIA 1.2 editable combobox with a listbox popup. Typing
 * does not filter the list: it scrolls it to the nearest quarter hour, and
 * Enter, Tab or leaving the field keeps the typed time as is. ArrowDown/Up
 * (Alt+ArrowDown) open the list and move through the options, Home/End and
 * PageUp/PageDown jump, Enter (or Alt+ArrowUp) picks the active option, Escape
 * closes the list and restores the previous time. Focus stays in the input throughout;
 * `aria-activedescendant` points screen readers at the active option.
 * Times are 24 h in every language, like the agenda.
 */
export const TimeComboBox = ({
  value,
  onChange,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: TimeComboBoxProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState(value);
  // Only set by keyboard navigation: typing leaves it null, so Enter keeps
  // the typed time rather than a nearby quarter hour.
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  // Option the list centres on when it opens or when the user types.
  const [anchorIndex, setAnchorIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = `${useId()}-listbox`;
  const optionId = (index: number) => `${listboxId}-${index}`;

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Centre the anchor option when the list opens or the typed time moves it.
  useLayoutEffect(() => {
    const list = listRef.current;
    const option = document.getElementById(`${listboxId}-${anchorIndex}`);
    if (!isOpen || !list || !option) {
      return;
    }
    list.scrollTop =
      option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
  }, [isOpen, anchorIndex, listboxId]);

  // Keep the active option visible while moving through the list.
  useEffect(() => {
    if (activeIndex === null) {
      return;
    }
    document
      .getElementById(`${listboxId}-${activeIndex}`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, listboxId]);

  /** The time the list starts from: the typed time if any, else the value. */
  const currentMinutes = () =>
    parseTypedMinutes(inputValue) ?? parseTypedMinutes(value) ?? 0;
  const currentIndex = () => nearestOptionIndex(currentMinutes());
  const firstIndex = (direction: 1 | -1) =>
    directedOptionIndex(currentMinutes(), direction);

  /** Opens the list, with the first option in `direction` active if given. */
  const open = (direction?: 1 | -1) => {
    setAnchorIndex(currentIndex());
    setActiveIndex(direction ? firstIndex(direction) : null);
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setActiveIndex(null);
  };

  const choose = (time: string) => {
    setInputValue(time);
    if (time !== value) {
      onChange(time);
    }
    close();
  };

  /** Keeps what was typed, normalised to HH:mm; unreadable input reverts. */
  const commitTyped = () => {
    const minutes = parseTypedMinutes(inputValue);
    choose(minutes === null ? value : formatMinutes(minutes));
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    let raw = event.target.value;

    // QoL: common typos for the separator become a colon.
    raw = raw.replace(/[.;h]/gi, ':');
    // Keep digits and the colon only.
    raw = raw.replace(/[^0-9:]/g, '');

    // One colon at most ("14:30:00" pasted → "14:30"), two digits each side;
    // without a colon, four digits ("1430").
    const parts = raw.split(':');
    raw =
      parts.length >= 2
        ? `${parts[0].slice(0, 2)}:${parts.slice(1).join('').slice(0, 2)}`
        : raw.slice(0, 4);

    setInputValue(raw);
    const minutes = parseTypedMinutes(raw);
    if (minutes !== null) {
      setAnchorIndex(nearestOptionIndex(minutes));
    }
    setActiveIndex(null);
    setIsOpen(true);
  };

  const move = (next: (from: number) => number) => {
    const from = activeIndex ?? currentIndex();
    setActiveIndex(Math.min(Math.max(next(from), 0), LAST_OPTION));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // An IME is still composing: its Enter confirms the composition.
    if (event.nativeEvent.isComposing) {
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!isOpen) {
          open(event.altKey ? undefined : 1);
        } else if (activeIndex === null) {
          setActiveIndex(firstIndex(1));
        } else {
          move((from) => from + 1);
        }
        return;
      case 'ArrowUp':
        event.preventDefault();
        if (!isOpen) {
          open(-1);
        } else if (event.altKey) {
          if (activeIndex === null) {
            commitTyped();
          } else {
            choose(TIME_OPTIONS[activeIndex]);
          }
        } else if (activeIndex === null) {
          setActiveIndex(firstIndex(-1));
        } else {
          move((from) => from - 1);
        }
        return;
      case 'Home':
      case 'End':
      case 'PageUp':
      case 'PageDown':
        // Closed list: these keep their text-editing meaning.
        if (!isOpen) {
          return;
        }
        event.preventDefault();
        if (event.key === 'Home') {
          move(() => 0);
        } else if (event.key === 'End') {
          move(() => LAST_OPTION);
        } else if (event.key === 'PageUp') {
          move((from) => from - PAGE_OPTIONS);
        } else {
          move((from) => from + PAGE_OPTIONS);
        }
        return;
      case 'Enter':
        if (!isOpen) {
          commitTyped();
          return;
        }
        // An open list consumes Enter so it never submits the form.
        event.preventDefault();
        if (activeIndex === null) {
          commitTyped();
        } else {
          choose(TIME_OPTIONS[activeIndex]);
        }
        return;
      case 'Escape':
        if (!isOpen) {
          return;
        }
        // The first Escape belongs to the list, the next one to the dialog.
        event.preventDefault();
        event.stopPropagation();
        setInputValue(value);
        close();
        return;
      default:
    }
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <input
        id={id}
        type="text"
        role="combobox"
        inputMode="numeric"
        autoComplete="off"
        value={inputValue}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-autocomplete="none"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen && activeIndex !== null ? optionId(activeIndex) : undefined
        }
        onClick={() => {
          if (!isOpen) {
            open();
          }
        }}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        onBlur={commitTyped}
        className="bg-surface border border-border-input rounded-button p-2 w-full focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent"
      />

      <ul
        ref={listRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        hidden={!isOpen}
        // A scrolling box is a tab stop in recent Chrome: Tab would land on
        // the list, which the blur commit then hides, dropping focus to <body>.
        tabIndex={-1}
        // Keep focus in the input on any press in the list (options, padding,
        // border): a blur would commit and close it before the click lands.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute z-50 w-full mt-1 py-1 bg-background border border-border-strong rounded-button max-h-47.5 overflow-y-auto custom-scrollbar"
      >
        {TIME_OPTIONS.map((time, index) => {
          const isSelected = time === value;
          const isActive = index === activeIndex;

          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- keys are handled on the combobox input through aria-activedescendant (WAI-ARIA combobox pattern); options never take focus.
            <li
              key={time}
              id={optionId(index)}
              role="option"
              aria-selected={isSelected}
              onClick={() => choose(time)}
              className={cn(
                'flex h-9 items-center justify-between border-l-3 border-transparent px-3 text-body-m text-text cursor-pointer hover:bg-surface-raised',
                isActive && 'border-accent bg-surface-raised',
                isSelected && 'font-semibold',
              )}
            >
              {time}
              {isSelected && (
                <Icon icon="check" size="sm" color="accent" aria-hidden />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
