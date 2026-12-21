import { useRovingTabs } from '@/hooks/ui/useRovingTabs';
import { cn } from '@/utils/cn';

interface TabsProps<Key extends string> {
  /** Prefix of the ids: `<idPrefix>-tab-<key>` and `<idPrefix>-panel-<key>`. */
  idPrefix: string;
  /** Accessible name of the tab list. */
  label: string;
  tabs: readonly { key: Key; label: string }[];
  activeKey: Key;
  onChange: (key: Key) => void;
  className?: string;
  tabClassName?: string;
}

/**
 * Tab list of the ARIA tabs pattern, with roving tabindex: only the active tab
 * is in the tab order; Left/Right/Home/End move between them.
 *
 * The caller renders one panel per tab, hidden when inactive:
 * `role="tabpanel"`, id `<idPrefix>-panel-<key>`, `aria-labelledby`
 * `<idPrefix>-tab-<key>`.
 */
export function Tabs<Key extends string>({
  idPrefix,
  label,
  tabs,
  activeKey,
  onChange,
  className,
  tabClassName,
}: TabsProps<Key>) {
  const { tabRef, onKeyDown } = useRovingTabs(
    tabs.map((tab) => tab.key),
    onChange,
  );

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('border-border flex gap-1 border-b', className)}
    >
      {tabs.map((tab, index) => {
        const isActive = activeKey === tab.key;
        return (
          <button
            key={tab.key}
            ref={tabRef(index)}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.key}`}
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel-${tab.key}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'text-button-m cursor-pointer rounded-none border-b-[2.5px] px-5 py-3 transition-colors',
              isActive
                ? 'border-accent text-text'
                : 'text-text-weaker hover:text-text border-transparent',
              tabClassName,
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
