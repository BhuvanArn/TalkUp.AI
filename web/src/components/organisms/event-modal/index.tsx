import { Button } from '@/components/atoms/button';
import ConfirmationModal from '@/components/atoms/confirmation-modal';
import { Icon } from '@/components/atoms/icon';
import IconAction from '@/components/atoms/icon-action';
import { ModalFocus } from '@/components/atoms/modal-focus';
import { TextArea } from '@/components/atoms/text-area';
import { TimeComboBox } from '@/components/atoms/time-combobox';
import { DateField } from '@/components/molecules/date-field';
import { InputMolecule } from '@/components/molecules/input-molecule';
import { useCalendarEventModal } from '@/hooks/calendar/useCalendarEventModal';
import { changeEventStart } from '@/utils/event-start';
import { EVENT_COLORS, EventColorName } from '@/utils/eventColors';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

interface CalendarModalProps {
  /**
   * Which form this is: the agenda page's, or Tali's panel's (« Modifier » on
   * a proposed event), which opens on any page. Only the one asked for shows.
   */
  host?: 'agenda' | 'tali';
}

/**
 * CalendarModal component.
 * Displays a modal for creating and editing calendar events.
 *
 * Opened from Tali's receipt, it holds what Tali proposes; saving goes through
 * the agenda as usual, and there is no Delete: the event is not Tali's yet.
 * It renders into `document.body`: Tali's panel (its transform) and the agenda
 * page (a size container, in browsers before 2025) would hold the fixed overlay.
 *
 * @returns The CalendarModal component for creating and editing calendar events.
 */
const CalendarModal = ({ host = 'agenda' }: CalendarModalProps) => {
  const { t } = useTranslation(['app', 'common']);
  const [deletion, setDeletion] = useState<'none' | 'asked' | 'cancelled'>(
    'none',
  );
  const isDeleteConfirmationOpen = deletion === 'asked';
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);

  const {
    isModalOpen,
    closeModal,
    modalEventToEdit,
    fromTali,
    formData,
    setFormData,
    errorMessage,
    handleSubmit,
    handleDelete,
    clearError,
  } = useCalendarEventModal();

  useEffect(() => {
    if (!isModalOpen) setDeletion('none');
  }, [isModalOpen]);

  const { title, description, color, startDate, startTime, endDate, endTime } =
    formData;

  // Date fields holding a refused date (31/02): shown with their error, never
  // reported, so the form still has the previous day. Submit must not send it.
  const [invalidDates, setInvalidDates] = useState({
    start: false,
    end: false,
  });
  // A refused date takes over from an older form error (« end before start »):
  // only the field's own error stays, already before the submit.
  const setDateValidity = (key: 'start' | 'end', valid: boolean) => {
    setInvalidDates((prev) => ({ ...prev, [key]: !valid }));
    if (!valid) clearError();
  };
  const submit = () => {
    const invalid = (['start', 'end'] as const).find((k) => invalidDates[k]);
    if (invalid) {
      clearError();
      document.getElementById(`event-modal-${invalid}-date`)?.focus();
      return;
    }
    void handleSubmit();
  };

  const handleChange = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };
  // The end follows the start, keeping the duration.
  const handleStartChange = (
    field: 'startDate' | 'startTime',
    value: string,
  ) => {
    setFormData((prev) => changeEventStart(prev, field, value));
  };

  const handleDeleteClick = () => {
    setDeletion('asked');
  };

  const handleCancelDelete = () => {
    setDeletion('cancelled');
  };

  const handleConfirmDelete = async () => {
    await handleDelete();
    // Still open: the delete failed. Not `none`, which would move the focus to
    // the title, maybe while the user types elsewhere.
    setDeletion((step) => (step === 'asked' ? 'cancelled' : step));
  };

  if (!isModalOpen || Boolean(fromTali) !== (host === 'tali')) return null;

  const modal = (
    <>
      <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
        <button
          type="button"
          className="w-full h-full absolute bg-scrim/40"
          onClick={closeModal}
          aria-label={t('agenda.eventModal.close')}
        />
        {/* The confirmation takes the keyboard over while it is open. */}
        {!isDeleteConfirmationOpen && (
          <ModalFocus
            dialogRef={dialogRef}
            initialRef={deletion === 'cancelled' ? deleteRef : titleRef}
            onEscape={closeModal}
          />
        )}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-modal-title"
          className="relative z-10 bg-white rounded-xl p-4 w-96 flex flex-col gap-3 animate-fadeIn"
        >
          <div className="flex items-center justify-between">
            <h2
              id="event-modal-title"
              className="text-body-xl-strong text-active flex items-center gap-2"
            >
              <Icon icon="schedule" size="lg" />
              {modalEventToEdit
                ? t('agenda.eventModal.editTitle')
                : t('agenda.eventModal.createTitle')}
            </h2>
            <IconAction
              icon="times"
              size="md"
              onClick={closeModal}
              ariaLabel={t('agenda.eventModal.close')}
            />
          </div>

          {errorMessage && (
            <div className="text-error text-body-s">{errorMessage}</div>
          )}

          <div className="flex flex-col gap-3 mb-3">
            <InputMolecule
              ref={titleRef}
              label={t('agenda.eventModal.titleLabel')}
              inputType="base"
              name="title"
              value={title}
              onChange={(e) => handleChange('title', e.target.value)}
              placeholder={t('agenda.eventModal.titlePlaceholder')}
            />

            <div>
              <label
                className="text-label-m text-idle"
                htmlFor="event-modal-description-text-area"
              >
                {t('agenda.eventModal.description')}
              </label>
              <TextArea
                id="event-modal-description-text-area"
                value={description}
                onChange={(e) => handleChange('description', e.target.value)}
                placeholder={t('agenda.eventModal.descriptionPlaceholder')}
                rows={3}
                className="w-full"
              />
            </div>

            {/* Rows shared by both columns (subgrid): an error under one date
                does not push its time below the other one. */}
            <div className="grid grid-cols-2 gap-x-4">
              <div className="row-span-3 grid grid-rows-subgrid gap-y-0">
                <label
                  className="text-label-m text-idle"
                  htmlFor="event-modal-start-date"
                >
                  {t('agenda.eventModal.start')}
                </label>
                <DateField
                  id="event-modal-start-date"
                  size="md"
                  value={startDate}
                  onChange={(day) => handleStartChange('startDate', day)}
                  onValidityChange={(valid) => setDateValidity('start', valid)}
                />
                <div className="pt-2">
                  <TimeComboBox
                    value={startTime}
                    onChange={(e) => handleStartChange('startTime', e)}
                    aria-label={t('agenda.eventModal.startTime')}
                  />
                </div>
              </div>
              <div className="row-span-3 grid grid-rows-subgrid gap-y-0">
                <label
                  className="text-label-m text-idle"
                  htmlFor="event-modal-end-date"
                >
                  {t('agenda.eventModal.end')}
                </label>
                <DateField
                  id="event-modal-end-date"
                  size="md"
                  value={endDate}
                  onChange={(day) => handleChange('endDate', day)}
                  onValidityChange={(valid) => setDateValidity('end', valid)}
                />
                <div className="pt-2">
                  <TimeComboBox
                    value={endTime}
                    onChange={(e) => handleChange('endTime', e)}
                    aria-label={t('agenda.eventModal.endTime')}
                  />
                </div>
              </div>
            </div>

            <div>
              <span
                className="text-label-m text-idle"
                id="event-modal-color-label"
              >
                {t('agenda.eventModal.color')}
              </span>
              <div
                className="flex gap-1 flex-wrap"
                role="group"
                aria-labelledby="event-modal-color-label"
              >
                {(Object.keys(EVENT_COLORS) as EventColorName[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={t(`agenda.eventModal.colors.${c}`)}
                    aria-pressed={color === c}
                    className="w-8 h-8 rounded-full cursor-pointer border-2 border-border"
                    style={{ backgroundColor: EVENT_COLORS[c].border }}
                    onClick={() => handleChange('color', c)}
                  >
                    {color === c && (
                      <span className="flex items-center justify-center h-full">
                        <Icon icon="check" size="xs" color="white" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            {modalEventToEdit && !fromTali && (
              <Button
                ref={deleteRef}
                color="error"
                onClick={handleDeleteClick}
                className="mr-auto"
              >
                {t('common:actions.delete')}
              </Button>
            )}
            <Button color="sidebar" onClick={closeModal}>
              {t('common:actions.cancel')}
            </Button>
            <Button color="accent" onClick={submit} disabled={!title.trim()}>
              {modalEventToEdit
                ? t('agenda.eventModal.update')
                : t('agenda.eventModal.create')}
              <Icon icon="save" size="sm" color="inherit" />
            </Button>
          </div>
        </div>
      </div>

      <ConfirmationModal
        isOpen={isDeleteConfirmationOpen}
        title={t('agenda.eventModal.deleteTitle')}
        message={t('agenda.eventModal.deleteMessage')}
        onCancel={handleCancelDelete}
        onConfirm={handleConfirmDelete}
        confirmText={t('common:actions.delete')}
        cancelText={t('common:actions.cancel')}
      />
    </>
  );

  return createPortal(modal, document.body);
};

export default CalendarModal;
