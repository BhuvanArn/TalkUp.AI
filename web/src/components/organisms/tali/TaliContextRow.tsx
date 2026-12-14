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
 * above the field, each element removable before sending. The application of
 * the page comes first, then the documents added with « + » (piste A of
 * `tali-ajouter`). With nothing to read, the row is not shown.
 */
interface TaliContextRowProps {
  chips: TaliChip[];
  /** Removes the element of that key */
  onRemove: (key: string) => void;
}

export const TaliContextRow = ({ chips, onRemove }: TaliContextRowProps) => {
  const { t } = useTranslation('app');
  const labelId = useId();

  if (!chips.length) return null;

  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <span id={labelId} className="text-body-s font-semibold text-text-weaker">
        {t('chat.context.label')}
      </span>
      <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {chips.map((chip) => (
          <li
            key={chip.key}
            className="inline-flex h-7 items-center gap-2 rounded-button bg-surface-raised pl-2 pr-0.5 text-body-s text-text-weak max-sm:h-8"
          >
            <Icon icon={chip.icon} size="xs" color="inherit" />
            {chip.label}
            <IconAction
              icon="times"
              size="xs"
              color="text-weakest"
              onClick={() => onRemove(chip.key)}
              ariaLabel={chip.removeLabel}
              className="hover:bg-surface-raised-hover max-sm:h-8 max-sm:w-8"
            />
          </li>
        ))}
      </ul>
    </div>
  );
};
