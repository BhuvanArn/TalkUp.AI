import IconAction from '@/components/atoms/icon-action';
import { useMiniCalendar } from '@/hooks/calendar/useMiniCalendar';
import { useLocale } from '@/hooks/i18n/useLocale';
import { cn } from '@/utils/cn';
import { isSameDay } from 'date-fns';
import { useTranslation } from 'react-i18next';

interface MiniCalendarProps {
  /** After a day is picked: a phone folds the month back. */
  onPick?: () => void;
  className?: string;
}

/**
 * MiniCalendar component.
 * A month to move through and pick a week or a day from. A dot marks the days
 * that hold something.
 *
 * @returns The MiniCalendar component.
 */
export const MiniCalendar = ({ onPick, className }: MiniCalendarProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const {
    days,
    monthYear,
    handlePrevMonth,
    handleNextMonth,
    handleDayClick,
    countEvents,
    selectedWeekStart,
    selectedWeekEnd,
    daysOfWeek,
  } = useMiniCalendar();

  return (
    <div
      className={cn('p-4 bg-white rounded-card', className)} // design-ok: the surface of the column's other cards
    >
      <div className="flex justify-between items-center mb-4">
        <span className="text-h5 text-text">{monthYear}</span>
        <div className="flex space-x-2">
          <IconAction
            icon="caret-left"
            onClick={handlePrevMonth}
            className="max-md:size-10 justify-center"
            aria-label={t('agenda.miniCalendar.previousMonth')}
          />
          <IconAction
            icon="caret-right"
            onClick={handleNextMonth}
            className="max-md:size-10 justify-center"
            aria-label={t('agenda.miniCalendar.nextMonth')}
          />
        </div>
      </div>

      <div className="grid grid-cols-7 mb-2" aria-hidden="true">
        {daysOfWeek.map((day) => (
          <span key={day} className="text-center text-body-s text-text-weak">
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {days.map((day) => {
          const isSelectedWeek =
            day.fullDate >= selectedWeekStart &&
            day.fullDate <= selectedWeekEnd;
          const isToday = isSameDay(day.fullDate, new Date());
          const count = countEvents(day.fullDate);
          const date = day.fullDate.toLocaleDateString(intlLocale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          });

          return (
            <button
              key={day.fullDate.getTime()}
              type="button"
              aria-label={
                count > 0
                  ? t('agenda.miniCalendar.dayWithEvents', { date, count })
                  : date
              }
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'relative h-9 max-md:h-10 flex items-center justify-center cursor-pointer rounded-button focus-ring focus-visible:z-20 focus-visible:ring-offset-0',
                isSelectedWeek && 'bg-accent-weak rounded-none',
                isSameDay(day.fullDate, selectedWeekStart) && 'rounded-l-full',
                isSameDay(day.fullDate, selectedWeekEnd) && 'rounded-r-full',
              )}
              onClick={() => {
                handleDayClick(day);
                onPick?.();
              }}
            >
              <span
                className={cn(
                  'w-6 h-6 flex items-center justify-center rounded-full text-body-s',
                  day.isNotCurrentMonth ? 'text-text-weaker' : 'text-text',
                  isSelectedWeek && 'font-medium',
                  isToday && 'bg-accent text-on-accent font-bold',
                )}
              >
                {day.date}
              </span>
              {count > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 size-1 rounded-full bg-accent"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default MiniCalendar;
