import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { PANEL_TABS, type PanelTab } from '@/config/panel-tabs';
import { cn } from '@/utils/cn';
import type { ParseKeys } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const TAB_LABEL_KEYS: Record<PanelTab, ParseKeys<'app'>> = {
  transcript: 'simulations.room.tabs.transcript',
  notes: 'simulations.room.tabs.notes',
  cheatSheet: 'simulations.room.tabs.cheatSheet',
  analysis: 'simulations.room.tabs.analysis',
};

interface SimulationSidePanelProps {
  id: string;
  /** Null while the panel is closed: the tabs stay mounted, hidden. */
  tab: PanelTab | null;
  onTabChange: (tab: PanelTab) => void;
  onClose: () => void;
  content: Record<PanelTab, ReactNode>;
}

/**
 * Transcript, notes, cheat sheet and speech analysis beside the stage. It pushes the stage
 * from `lg` up and lies over it below.
 */
export default function SimulationSidePanel({
  id,
  tab,
  onTabChange,
  onClose,
  content,
}: SimulationSidePanelProps) {
  const { t } = useTranslation('app');

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!tab || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) {
      return;
    }
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const index =
      (PANEL_TABS.indexOf(tab) + step + PANEL_TABS.length) % PANEL_TABS.length;
    onTabChange(PANEL_TABS[index]);
    document.getElementById(`${id}-tab-${PANEL_TABS[index]}`)?.focus();
  };

  return (
    <aside
      id={id}
      aria-label={t('simulations.room.panel')}
      hidden={tab === null}
      className={cn(
        'bg-background text-text rounded-card min-h-0 flex-col overflow-hidden text-left',
        // Over the header and the video: the captions, the turn line and the
        // controls stay in sight, however tall they are.
        'max-lg:z-40 max-lg:col-start-1 max-lg:row-span-2 max-lg:row-start-1 max-lg:mx-2 max-lg:mt-2',
        'lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:mr-4 lg:mb-4',
        tab === null ? 'hidden' : 'flex',
      )}
    >
      <div className="border-border flex items-center justify-between gap-1 border-b px-2">
        <div role="tablist" className="flex min-w-0">
          {PANEL_TABS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`${id}-tab-${value}`}
              aria-selected={tab === value}
              aria-controls={`${id}-${value}`}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => onTabChange(value)}
              onKeyDown={onKeyDown}
              className={cn(
                'text-button-m focus-ring -mb-px h-12 cursor-pointer border-b-2 px-2 focus-visible:ring-inset',
                tab === value
                  ? 'border-accent text-text'
                  : 'text-text-weaker hover:text-text border-transparent',
              )}
            >
              {t(TAB_LABEL_KEYS[value])}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="text"
          color="neutral"
          size="sm"
          squared
          aria-label={t('simulations.room.closePanel')}
          onClick={onClose}
        >
          <Icon icon="times" size="sm" aria-hidden="true" />
        </Button>
      </div>
      {PANEL_TABS.map((value) => (
        <div
          key={value}
          role="tabpanel"
          id={`${id}-${value}`}
          aria-labelledby={`${id}-tab-${value}`}
          hidden={tab !== value}
          className={cn(
            'min-h-0 flex-1 flex-col overflow-y-auto',
            tab === value ? 'flex' : 'hidden',
          )}
        >
          {content[value]}
        </div>
      ))}
    </aside>
  );
}
