import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import IconAction from '@/components/atoms/icon-action';
import { SwitchButton } from '@/components/atoms/switch-button';
import MiniCalendar from '@/components/molecules/mini-calendar';
import { useAgendaView } from '@/hooks/calendar/useAgendaView';
import { usePeriodNavigation } from '@/hooks/calendar/usePeriodNavigation';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { newEventSlot } from '@/utils/agenda-events';
import { cn } from '@/utils/cn';
import { isThisWeek } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Head of the calendar: the period on screen, the way to the others, and the
 * creation of an event. On a phone the period unfolds the month, which has no
 * column of its own there, and the views are not offered (`useAgendaView`).
 */
const CalendarControlBar = () => {
  const { t } = useTranslation('app');
  const {
    currentDate,
    setCalendarViewMode,
    setCalendarLayoutMode,
    openModalForCreation,
  } = useCalendarStore();
  const { isPhone, viewMode, layoutMode } = useAgendaView();
  const { label, isDay, showsToday, goToPrevious, goToNext, goToToday } =
    usePeriodNavigation();
  const [isMonthOpen, setIsMonthOpen] = useState(false);

  const handleCreateEvent = () => {
    const now = new Date();
    // In this week's columns: today, unless a later day was picked.
    const isPastDayOfThisWeek =
      !isDay &&
      currentDate < now &&
      isThisWeek(currentDate, { weekStartsOn: 1 });
    const day = isPastDayOfThisWeek ? now : currentDate;
    const { start, end } = newEventSlot(day, now);
    openModalForCreation(start, end);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="min-w-0 text-h5 text-text first-letter:uppercase"
          aria-live="polite"
        >
          {isPhone ? (
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 rounded-button cursor-pointer text-left focus-ring"
              aria-expanded={isMonthOpen}
              onClick={() => setIsMonthOpen((open) => !open)}
            >
              {label}
              <Icon
                icon="caret-down"
                size="sm"
                aria-hidden="true"
                className={cn(
                  'shrink-0 transition-transform motion-reduce:transition-none',
                  isMonthOpen && 'rotate-180',
                )}
              />
            </button>
          ) : (
            label
          )}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <IconAction
            icon="caret-left"
            onClick={goToPrevious}
            className="size-10 md:size-8 justify-center"
            aria-label={t(
              isDay
                ? 'agenda.controlBar.previousDay'
                : 'agenda.controlBar.previousWeek',
            )}
          />
          <IconAction
            icon="caret-right"
            onClick={goToNext}
            className="size-10 md:size-8 justify-center"
            aria-label={t(
              isDay
                ? 'agenda.controlBar.nextDay'
                : 'agenda.controlBar.nextWeek',
            )}
          />
        </div>
      </div>

      {isPhone && isMonthOpen && (
        <MiniCalendar
          className="border border-border"
          onPick={() => setIsMonthOpen(false)}
        />
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button
          variant="outlined"
          color="sidebar"
          size={isPhone ? 'md' : 'sm'}
          onClick={goToToday}
          disabled={showsToday}
        >
          {t('agenda.controlBar.today')}
        </Button>
        {!isPhone && (
          <>
            <SwitchButton
              label={t('agenda.controlBar.period')}
              leftLabel={t('agenda.controlBar.week')}
              rightLabel={t('agenda.controlBar.day')}
              activeView={viewMode === 'week' ? 'left' : 'right'}
              onSwitch={(view) =>
                setCalendarViewMode(view === 'left' ? 'week' : 'day')
              }
            />
            <SwitchButton
              label={t('agenda.controlBar.layout')}
              leftLabel={t('agenda.controlBar.table')}
              rightLabel={t('agenda.controlBar.list')}
              activeView={layoutMode === 'table' ? 'left' : 'right'}
              onSwitch={(view) =>
                setCalendarLayoutMode(view === 'left' ? 'table' : 'list')
              }
            />
          </>
        )}
        <Button
          color="accent"
          size={isPhone ? 'md' : 'sm'}
          className="ml-auto shrink-0 whitespace-nowrap"
          onClick={handleCreateEvent}
        >
          {t('agenda.controlBar.createEvent')}
          <Icon icon="plus" size="sm" color="inherit" />
        </Button>
      </div>
    </div>
  );
};

export default CalendarControlBar;
