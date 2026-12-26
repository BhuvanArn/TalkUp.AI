import { CalendarEvent, useCalendarStore } from '@/stores/useCalendarStore';
import {
  EVENT_COLORS,
  EventColorName,
  getEventColorNameFromHex,
} from '@/utils/eventColors';
import { format } from 'date-fns';
import type { ParseKeys } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Interface representing the form data for the event modal.
 */
export interface EventFormData {
  title: string;
  description: string;
  color: EventColorName;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

/**
 * Return type for the useCalendarEventModal hook.
 */
export interface UseCalendarEventModalReturn {
  isModalOpen: boolean;
  closeModal: () => void;
  modalEventToEdit: CalendarEvent | null;
  /** The form was opened by Tali's receipt (« Modifier »). */
  fromTali: boolean;
  formData: EventFormData;
  setFormData: React.Dispatch<React.SetStateAction<EventFormData>>;
  errorMessage: string | null;
  /** Drops the form error, when a field error takes over. */
  clearError: () => void;
  handleSubmit: () => Promise<void>;
  handleDelete: () => Promise<void>;
  handleInputChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => void;
}

/**
 * Custom hook to manage the logic of the calendar event modal.
 * Handles form state, validation, and submission for creating or editing events.
 *
 * @returns {UseCalendarEventModalReturn} An object containing modal state, form data, and handlers.
 */
export const useCalendarEventModal = (): UseCalendarEventModalReturn => {
  const {
    isModalOpen,
    closeModal,
    addEvent,
    updateEvent,
    deleteEvent,
    modalInitialDate,
    modalInitialEndDate,
    modalEventToEdit,
    modalTali,
  } = useCalendarStore();

  const [formData, setFormData] = useState<EventFormData>({
    title: '',
    description: '',
    color: 'blue',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
  });

  const { t } = useTranslation('app');
  // A translation key, translated below at render so the message follows a
  // language switch.
  const [errorKey, setErrorKey] = useState<ParseKeys<'app'> | null>(null);

  // Initialize form data when the modal opens or the event to edit changes
  useEffect(() => {
    if (modalEventToEdit) {
      const { start, end, title, description, color } = modalEventToEdit;
      setFormData({
        title,
        description: description || '',
        color: getEventColorNameFromHex(color || ''),
        startDate: format(start, 'yyyy-MM-dd'),
        startTime: format(start, 'HH:mm'),
        endDate: format(end, 'yyyy-MM-dd'),
        endTime: format(end, 'HH:mm'),
      });
    } else if (modalInitialDate) {
      const start = modalInitialDate;
      const end =
        modalInitialEndDate || new Date(start.getTime() + 60 * 60 * 1000);

      setFormData({
        // What Tali proposes, when its receipt opened the form.
        title: modalTali?.title ?? '',
        description: '',
        color: 'blue',
        startDate: format(start, 'yyyy-MM-dd'),
        startTime: format(start, 'HH:mm'),
        endDate: format(end, 'yyyy-MM-dd'),
        endTime: format(end, 'HH:mm'),
      });
    }
    setErrorKey(null);
  }, [
    modalEventToEdit,
    isModalOpen,
    modalInitialDate,
    modalInitialEndDate,
    modalTali,
  ]);

  // Close modal on unmount
  useEffect(() => {
    return () => {
      closeModal();
    };
  }, [closeModal]);

  const handleSubmit = async () => {
    setErrorKey(null);
    const {
      title,
      description,
      color,
      startDate,
      startTime,
      endDate,
      endTime,
    } = formData;

    if (!title.trim()) {
      setErrorKey('agenda.eventModal.errors.titleRequired');
      return;
    }

    const startDateTime = new Date(`${startDate}T${startTime}`);
    const endDateTime = new Date(`${endDate}T${endTime}`);

    if (isNaN(startDateTime.getTime()) || isNaN(endDateTime.getTime())) {
      setErrorKey('agenda.eventModal.errors.invalidDate');
      return;
    }

    if (endDateTime <= startDateTime) {
      setErrorKey('agenda.eventModal.errors.endBeforeStart');
      return;
    }

    if (startDate !== endDate) {
      setErrorKey('agenda.eventModal.errors.multiDay');
      return;
    }

    const eventData = {
      title,
      description,
      color: EVENT_COLORS[color].hex,
      start_at: startDateTime.toISOString(),
      end_at: endDateTime.toISOString(),
      // The form always gives hours, even to an event Tali made all day.
      all_day: false,
    };

    // Read before saving: the store forgets it once the form closes.
    const tali = modalTali;
    tali?.onSaving?.();
    const saved = modalEventToEdit
      ? await updateEvent(modalEventToEdit.id, eventData)
      : await addEvent(eventData);
    tali?.onSaved(saved);
  };

  const handleDelete = async () => {
    if (modalEventToEdit) {
      await deleteEvent(modalEventToEdit.id);
    }
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  return {
    isModalOpen,
    closeModal,
    modalEventToEdit,
    fromTali: !!modalTali,
    formData,
    setFormData,
    errorMessage: errorKey ? t(errorKey) : null,
    clearError: () => setErrorKey(null),
    handleSubmit,
    handleDelete,
    handleInputChange,
  };
};
