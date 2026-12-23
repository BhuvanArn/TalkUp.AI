import {
  TaliChangedTag,
  useTaliChangedMark,
} from '@/components/molecules/tali-changed-tag';
import { eventClass } from '@/hooks/calendar/useRevealEvent';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { cn } from '@/utils/cn';
import { getEventColorData } from '@/utils/eventColors';
import { useTranslation } from 'react-i18next';

import { ListEventBlockProps } from './types';

/**
 * ListEventBlock component.
 * An event of the calendar list: a bar of its colour, its hours, its title. An
 * application's interview says where it leads instead.
 *
 * @param {ListEventBlockProps} props The properties object.
 * @returns {JSX.Element} The rendered event block for the list view.
 */
const ListEventBlock = ({ event, onClick }: ListEventBlockProps) => {
  const { t } = useTranslation('app');
  const { revealedId } = useCalendarStore();
  const { title, subtitle, color, startTime, endTime, originalEvent } = event;
  const { id, allDay, applicationId, user_id } = originalEvent;
  const tali = useTaliChangedMark('agenda_event', id, 'inset');

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative block w-full overflow-hidden rounded-button py-2 pr-3 pl-5 text-left cursor-pointer transition-colors hover:bg-surface-hover focus-ring',
        eventClass(id),
        revealedId === id && 'agenda-revealed',
        user_id === 'temp-user' && 'opacity-60 cursor-wait',
        tali.className,
      )}
    >
      <span
        className={cn(
          'absolute left-1 top-2 bottom-2 w-[3px] rounded-full',
          applicationId && 'bg-accent',
        )}
        style={
          applicationId
            ? undefined
            : { backgroundColor: getEventColorData(color).border }
        }
        aria-hidden="true"
      />
      <span className="block text-body-s text-text-weak">
        {allDay
          ? t(applicationId ? 'agenda.interview.noTime' : 'agenda.allDay')
          : t('agenda.timeRange', { start: startTime, end: endTime })}
      </span>
      <span className="block text-body-m font-semibold text-text break-words">
        {title}
      </span>
      {tali.change && (
        <TaliChangedTag
          kind="agenda_event"
          change={tali.change}
          className="mt-1"
        />
      )}
      {subtitle && (
        <span className="text-body-s text-text-weak line-clamp-2 break-words">
          {subtitle}
        </span>
      )}
      {applicationId && (
        <span className="block text-body-s font-semibold text-text-link">
          {t(
            originalEvent.end > new Date()
              ? 'agenda.interview.prepare'
              : 'agenda.interview.past',
          )}
        </span>
      )}
    </button>
  );
};

export default ListEventBlock;
