import { useLocale } from '@/hooks/i18n/useLocale';
import { useTranslation } from 'react-i18next';

import { iconMap } from '../../atoms/icon/icon-map';

const FileIcon = iconMap.cv;
const TrashIcon = iconMap.delete;

interface SelectedFileProps {
  file: File;
  onRemove: () => void;
}

/**
 * SelectedFile Molecule
 * @description A chosen PDF (CV or job offer): its name, size and "Ready",
 * on a success tint, with a Remove action.
 */
export const SelectedFile = ({ file, onRemove }: SelectedFileProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const size = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(file.size / 1024 / 1024);

  return (
    <div className="bg-success-weaker border-border rounded-card flex items-center gap-4 border p-4">
      <span className="bg-background text-success rounded-button flex h-10 w-10 shrink-0 items-center justify-center">
        <FileIcon size={20} aria-hidden="true" />
      </span>
      <p className="m-0 min-w-0 flex-1">
        <span className="text-body-m text-text block truncate font-semibold">
          {file.name}
        </span>
        <span className="text-body-s text-text-weak">
          {t('cv.file.ready', { size })}
        </span>
      </p>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('cv.file.removeLabel', { name: file.name })}
        className="text-body-s text-error focus-ring rounded-button flex min-h-10 cursor-pointer items-center gap-1 px-2 font-semibold hover:underline"
      >
        <TrashIcon size={16} aria-hidden="true" />
        {t('cv.file.remove')}
      </button>
    </div>
  );
};
