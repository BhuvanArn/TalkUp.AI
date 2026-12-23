import {
  TaliChangedTag,
  useTaliChangedMark,
} from '@/components/molecules/tali-changed-tag';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { inWholeDayRow } from '@/utils/agenda-events';
import { cn } from '@/utils/cn';
import { getEventColorData } from '@/utils/eventColors';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';

import { CalendarTableEventItemProps } from './types';

/**
 * CalendarTableEventItem component to display a single event in the calendar:
 * a line in the whole-day row, a box as tall as its hours below.
 *
 * @param param0 Props for the CalendarTableEventItem component.
 * @returns A styled event item for the calendar.
 */
const CalendarTableEventItem = ({
  event,
  continuesPrior,
}: CalendarTableEventItemProps) => {
  const { t } = useTranslation('app');
  const { revealedId } = useCalendarStore();
  const { id, title, description, color, start, end, allDay, applicationId } =
    event;
  const colors = getEventColorData(color ?? '');
  const tali = useTaliChangedMark('agenda_event', id, 'inset');
  const revealed = revealedId === id && 'agenda-revealed';

  if (inWholeDayRow(event)) {
    return (
      // A button: react-big-calendar gives this row nothing for the keyboard.
      // Its own click handler, around this one, opens the event.
      <button
        type="button"
        className={cn(
          'line-clamp-3 w-full rounded-button px-1.5 py-1 text-left text-body-s font-semibold break-words hyphens-auto cursor-pointer focus-ring',
          applicationId ? 'bg-accent text-on-accent' : 'text-text',
          revealed,
          tali.className,
        )}
        style={applicationId ? undefined : { background: colors.background }}
      >
        {!allDay &&
          `${
            continuesPrior
              ? t('agenda.until', { time: format(end, 'HH:mm') })
              : format(start, 'HH:mm')
          } `}
        {title}
      </button>
    );
  }

  return (
    <div
      className={cn(
        '@container h-full w-full overflow-hidden rounded-b-button px-1.5 py-0.5 text-body-s text-text break-words hyphens-auto',
        revealed,
        tali.className,
      )}
      style={{
        background: colors.background,
        borderTop: `2px solid ${colors.border}`,
      }}
    >
      {/* The title first: a short event in a narrow day has room for one
          line, and it is the one that says which event it is. */}
      <span className="block font-semibold">{title}</span>
      {tali.change && (
        <TaliChangedTag kind="agenda_event" change={tali.change} />
      )}
      {/* The box is as tall as its hours: the start is enough in a week. */}
      <span className="block @min-[6rem]:hidden">{format(start, 'HH:mm')}</span>
      <span className="hidden @min-[6rem]:block">
        {t('agenda.timeRange', {
          start: format(start, 'HH:mm'),
          end: format(end, 'HH:mm'),
        })}
      </span>
      {description && (
        <span className="block text-text-weak">{description}</span>
      )}
    </div>
  );
};

export default CalendarTableEventItem;
