import { Icon } from '@/components/atoms/icon';
import { IconAction } from '@/components/atoms/icon-action';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * TaliContextRow
 *
 * « Tali lit » (piste B of `tali-fenetre`): what Tali answers from, in a row
 * above the field, each element removable before sending. For now the only
 * element is the application the page shows; the documents of « Ajouter »
 * and the attached files come with the next lots of issue 237. With nothing to
 * read, the row is not shown.
 */
interface TaliContextRowProps {
  /** The application Tali reads, or none */
  application?: { companyName: string };
  /** Stops grounding the chat on that application */
  onRemoveApplication: () => void;
}

export const TaliContextRow = ({
  application,
  onRemoveApplication,
}: TaliContextRowProps) => {
  const { t } = useTranslation('app');
  const labelId = useId();

  if (!application) return null;

  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <span id={labelId} className="text-body-s font-semibold text-text-weaker">
        {t('chat.context.label')}
      </span>
      <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        <li className="inline-flex h-7 items-center gap-2 rounded-button bg-surface-raised pl-2 pr-0.5 text-body-s text-text-weak">
          <Icon icon="applications" size="xs" color="inherit" />
          {t('chat.scope.label', { company: application.companyName })}
          <IconAction
            icon="times"
            size="xs"
            color="text-weakest"
            onClick={onRemoveApplication}
            ariaLabel={t('chat.scope.remove', {
              company: application.companyName,
            })}
            className="hover:bg-surface-raised-hover"
          />
        </li>
      </ul>
    </div>
  );
};
