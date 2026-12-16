import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { useDismiss } from '@/hooks/ui/useDismiss';
import { useId, useRef, useState } from 'react';

export interface FilterOption {
  value: string;
  label: string;
  /** How many items this option keeps, shown after its label. */
  count?: number;
}

interface FilterMenuProps {
  /** Trigger label, also the name of the option group. */
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Checkboxes when true (any number), radios when false (one at most). */
  multiple?: boolean;
  /** Label of the button that empties the selection. */
  clearLabel: string;
  /** Trigger text once something is selected, e.g. "Status · 2". */
  selectedSummary?: string;
}

/**
 * Toolbar filter: a button that opens a short list of checkboxes (or radios)
 * under it. Each change applies at once, no "Apply" step. Escape or a press
 * outside closes it; Escape gives focus back to the button.
 */
export const FilterMenu = ({
  label,
  options,
  selected,
  onChange,
  multiple = true,
  clearLabel,
  selectedSummary,
}: FilterMenuProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const groupName = useId();
  const CaretIcon = iconMap['caret-down'];
  const isActive = selected.length > 0;

  useDismiss(rootRef, isOpen, (cause) => {
    setIsOpen(false);
    const active = document.activeElement;
    if (
      cause === 'escape' &&
      (!active || active === document.body || rootRef.current?.contains(active))
    ) {
      buttonRef.current?.focus();
    }
  });

  const toggle = (value: string, checked: boolean) => {
    if (!multiple) {
      onChange(checked ? [value] : []);
      return;
    }
    onChange(
      checked
        ? [...selected, value]
        : selected.filter((item) => item !== value),
    );
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        onClick={() => setIsOpen((open) => !open)}
        className={`text-button-m focus-ring inline-flex h-10 cursor-pointer items-center gap-2 rounded-button border px-3 whitespace-nowrap transition-colors ${
          isActive
            ? 'border-accent bg-accent-weaker text-text'
            : 'border-border-input bg-background text-text hover:bg-surface-hover'
        }`}
      >
        {isActive && selectedSummary ? selectedSummary : label}
        <CaretIcon
          size={14}
          aria-hidden="true"
          className={`text-text-weaker transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      {isOpen && (
        <div
          id={panelId}
          role="group"
          aria-label={label}
          className="border-border bg-background rounded-card absolute top-[calc(100%+4px)] left-0 z-30 flex max-h-80 w-max max-w-[min(18rem,80vw)] min-w-56 flex-col overflow-y-auto border p-1 shadow-lg"
        >
          {options.map((option) => (
            <label
              key={option.value}
              className="text-body-m text-text hover:bg-surface-hover flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5"
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={multiple ? undefined : groupName}
                checked={selected.includes(option.value)}
                onChange={(event) => toggle(option.value, event.target.checked)}
                className="accent-accent focus-ring h-5 w-5 shrink-0 cursor-pointer"
              />
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.count !== undefined && (
                <span className="text-body-s text-text-weaker tabular-nums">
                  {option.count}
                </span>
              )}
            </label>
          ))}
          {isActive && (
            <div className="border-border mt-1 border-t px-1 pt-1">
              <Button
                type="button"
                variant="text"
                color="accent"
                size="sm"
                onClick={() => onChange([])}
                className="text-accent-hover"
              >
                {clearLabel}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default FilterMenu;
