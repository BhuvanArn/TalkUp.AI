import { Icon } from '@/components/atoms/icon';
import { IconAction } from '@/components/atoms/icon-action';
import type { IconName } from '@/components/atoms/icon/icon-map';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

/** One element of « Tali lit », translated by the caller. */
export interface TaliChip {
  /** Stable key: kind and id */
  key: string;
  icon: IconName;
  label: string;
  /** Name of its remove button */
  removeLabel: string;
}

/**
 * TaliContextRow
 *
 * « Tali lit » (piste B of `tali-fenetre`): what Tali answers from, in a row
 * above the field, each element removable before sending: one chip per
 * element sent. What the page designates comes first, then the documents
 * added with « + » (piste A of `tali-ajouter`). The chips wrap; a name too
 * long for the panel is cut with an ellipsis, its remove button still in
 * view. With nothing to read, the row is not shown. A notice under the chips
 * says why sending waits (more than Tali reads at once).
 */
interface TaliContextRowProps {
  chips: TaliChip[];
  /** Removes the element of that key */
  onRemove: (key: string) => void;
  /** Why sending waits; its id names it from the send button */
  notice?: { id: string; text: string };
}

export const TaliContextRow = ({
  chips,
  onRemove,
  notice,
}: TaliContextRowProps) => {
  const { t } = useTranslation('app');
  const labelId = useId();

  if (!chips.length && !notice) return null;

  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <span id={labelId} className="text-body-s font-semibold text-text-weaker">
        {t('chat.context.label')}
      </span>
      <ul
        aria-labelledby={labelId}
        className="flex min-w-0 max-w-full flex-wrap gap-1.5"
      >
        {chips.map((chip) => (
          <li
            key={chip.key}
            className="inline-flex h-7 max-w-full items-center gap-2 rounded-button bg-surface-raised pl-2 pr-0.5 text-body-s text-text-weak max-sm:h-8"
          >
            <Icon
              icon={chip.icon}
              size="xs"
              color="inherit"
              className="shrink-0"
            />
            <span title={chip.label} className="min-w-0 truncate">
              {chip.label}
            </span>
            <IconAction
              icon="times"
              size="xs"
              color="text-weakest"
              onClick={() => onRemove(chip.key)}
              ariaLabel={chip.removeLabel}
              className="shrink-0 hover:bg-surface-raised-hover max-sm:h-8 max-sm:w-8"
            />
          </li>
        ))}
      </ul>
      {notice && (
        <p
          id={notice.id}
          role="status"
          className="flex basis-full gap-1.5 text-body-s text-text-weak"
        >
          <Icon
            icon="warning"
            size="xs"
            color="inherit"
            className="mt-0.5 shrink-0 text-error"
          />
          <span>{notice.text}</span>
        </p>
      )}
    </div>
  );
};
