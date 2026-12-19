import { Icon } from '@/components/atoms/icon';
import type { TaliChange } from '@/services/tali/actions';
import type { TaliActionTarget } from '@/services/tali/types';
import { useTaliChange } from '@/stores/useTaliChangesStore';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

const LABELS: Record<
  TaliActionTarget['kind'],
  Record<TaliChange, ParseKeys<'app'>>
> = {
  application: {
    changed: 'chat.changed.application',
    created: 'chat.changed.application',
  },
  note: { changed: 'chat.changed.note', created: 'chat.changed.noteCreated' },
  agenda_event: {
    changed: 'chat.changed.event',
    created: 'chat.changed.eventCreated',
  },
};

interface TaliChangedTagProps {
  kind: TaliActionTarget['kind'];
  change: TaliChange;
  className?: string;
}

/**
 * TaliChangedTag
 *
 * « Modifiée par Tali » on an object Tali changed (G2), next to its accent
 * border, so the change is said in words and not by colour alone: 12 px,
 * semibold, `text-link`, with a pencil.
 *
 * @example
 * const change = useTaliChange('application', id);
 * <div className={change ? 'tali-changed' : ''}>
 *   {change && <TaliChangedTag kind="application" change={change} />}
 * </div>
 */
export const TaliChangedTag = ({
  kind,
  change,
  className = '',
}: TaliChangedTagProps) => {
  const { t } = useTranslation('app');
  return (
    <p
      className={`flex items-center gap-1.5 text-body-s font-semibold text-text-link ${className}`}
    >
      <Icon
        icon="pencil"
        size="sm"
        color="inherit"
        className="h-3.5 w-3.5 shrink-0"
      />
      <span>{t(LABELS[kind][change])}</span>
    </p>
  );
};

/** The border class and tag of an object, from whether Tali changed it. */
export const useTaliChangedMark = (
  kind: TaliActionTarget['kind'],
  id: string | null | undefined,
  /** How the element draws it: its own border, a ring, or inside its edges */
  ring: TaliMarkStyle = 'border',
) => {
  const change = useTaliChange(kind, id);
  return { change, className: taliMarkClass(change, ring) };
};

export type TaliMarkStyle = 'border' | 'ring' | 'inset';

/** The class of the accent border, or nothing when Tali did not change it. */
export const taliMarkClass = (
  change: TaliChange | null,
  style: TaliMarkStyle = 'border',
): string =>
  change
    ? style === 'border'
      ? 'tali-changed'
      : style === 'ring'
        ? 'tali-changed-ring'
        : 'tali-changed-inset'
    : '';
