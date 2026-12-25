import { EVENT_COLORS } from '@/utils/eventColors';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { vi } from 'vitest';

// Mock child components to keep tests focused on the modal logic

vi.mock('@/components/atoms/button', () => ({
  Button: (props: any) => (
    <button {...props} data-testid={props['data-testid'] ?? undefined}>
      {props.children}
    </button>
  ),
}));

vi.mock('@/components/atoms/icon', () => ({
  Icon: (props: any) => <span data-testid={`icon-${props.icon}`} />,
}));

vi.mock('@/components/atoms/icon-action', () => ({
  __esModule: true,
  default: (props: any) => (
    <button data-testid="icon-action" onClick={props.onClick} />
  ),
}));

vi.mock('@/components/atoms/text-area', () => ({
  TextArea: (props: any) => <textarea data-testid="text-area" {...props} />,
}));

vi.mock('@/components/atoms/time-combobox', () => ({
  TimeComboBox: (props: any) => (
    <input
      data-testid="time-combobox"
      id={props.id}
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  ),
}));

// The real field loads i18n and the calendar: too slow for this modal's
// first test. Its own tests cover it.
vi.mock('@/components/molecules/date-field', () => ({
  DateField: (props: any) => (
    <input
      data-testid="date-field"
      id={props.id}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  ),
}));

vi.mock('@/components/molecules/input-molecule', () => ({
  InputMolecule: (props: any) => (
    <input data-testid="input-molecule" {...props} />
  ),
}));

// Helper to dynamically mock the hook and import the component after mocking
const loadComponentWithMock = async (mockHook: any) => {
  // Ensure fresh module state per test
  vi.resetModules();
  vi.doMock('@/hooks/calendar/useCalendarEventModal', () => ({
    useCalendarEventModal: () => mockHook,
  }));

  const mod = await import('./index');
  return mod.default;
};

describe('CalendarModal / event-modal', () => {
  it('renders nothing when modal is closed', async () => {
    const mockHook = {
      isModalOpen: false,
      closeModal: vi.fn(),
      modalEventToEdit: null,
      formData: {
        title: '',
        description: '',
        color: 'blue',
        startDate: '',
        startTime: '',
        endDate: '',
        endTime: '',
      },
      setFormData: vi.fn(),
      errorMessage: '',
      handleSubmit: vi.fn(),
      handleDelete: vi.fn(),
    };

    const CalendarModal = await loadComponentWithMock(mockHook);
    const { container } = render(<CalendarModal />);
    // When closed, nothing should be rendered
    expect(container.firstChild).toBeNull();
  });

  it('renders create mode, shows fields and Cancel triggers closeModal', async () => {
    const setFormData = vi.fn();
    const closeModal = vi.fn();
    const handleSubmit = vi.fn();

    const mockHook = {
      isModalOpen: true,
      closeModal,
      modalEventToEdit: null,
      formData: {
        title: '',
        description: '',
        color: 'blue',
        startDate: '2025-12-01',
        startTime: '09:00',
        endDate: '2025-12-01',
        endTime: '10:00',
      },
      setFormData,
      errorMessage: '',
      handleSubmit,
      handleDelete: vi.fn(),
    };

    const CalendarModal = await loadComponentWithMock(mockHook);
    render(<CalendarModal />);

    // Heading for create
    expect(screen.getByText('Create Event')).toBeInTheDocument();

    // Dates take their name from the visible Start / End labels.
    expect(screen.getByLabelText('Start')).toHaveAttribute(
      'id',
      'event-modal-start-date',
    );
    expect(screen.getByLabelText('Start')).not.toHaveAttribute('aria-label');
    expect(screen.getByLabelText('End')).toHaveAttribute(
      'id',
      'event-modal-end-date',
    );
    expect(screen.getByLabelText('End')).not.toHaveAttribute('aria-label');
    expect(
      screen.getByRole('textbox', { name: 'Start time' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'End time' }),
    ).toBeInTheDocument();

    // Cancel button should be present and call closeModal
    const cancelBtn = screen.getByText('Cancel');
    fireEvent.click(cancelBtn);
    expect(closeModal).toHaveBeenCalled();

    // Submit button should be disabled because title is empty
    const submitBtn = screen.getByText('Create');
    expect(submitBtn.closest('button')).toBeDisabled();

    // Color buttons exist
    const colorButtons = within(
      screen.getByRole('group', { name: 'Color' }),
    ).getAllByRole('button');
    expect(colorButtons.length).toBe(Object.keys(EVENT_COLORS).length);

    // Click a color button and ensure setFormData was called with updater
    fireEvent.click(colorButtons[0]);
    expect(setFormData).toHaveBeenCalled();
    const lastCallArg =
      setFormData.mock.calls[setFormData.mock.calls.length - 1][0];
    // If the setter was called with a function, apply it to a sample prev
    if (typeof lastCallArg === 'function') {
      const result = lastCallArg({ color: 'initial' });
      // The result should include the selected color key
      const selected = Object.keys(EVENT_COLORS)[0];
      expect(result.color).toBe(selected);
    }
  });

  it('shows error message and update/delete flow in edit mode', async () => {
    const handleDelete = vi.fn();
    const mockHook = {
      isModalOpen: true,
      closeModal: vi.fn(),
      modalEventToEdit: { id: '1', title: 't' },
      formData: {
        title: 'My title',
        description: 'desc',
        color: 'green',
        startDate: '2025-12-01',
        startTime: '09:00',
        endDate: '2025-12-01',
        endTime: '10:00',
      },
      setFormData: vi.fn(),
      errorMessage: 'Some error',
      handleSubmit: vi.fn(),
      handleDelete,
    };

    const CalendarModal = await loadComponentWithMock(mockHook);
    render(<CalendarModal />);

    // Edit title
    expect(screen.getByText('Edit Event')).toBeInTheDocument();

    // Error message shown
    expect(screen.getByText('Some error')).toBeInTheDocument();

    // First delete click opens the confirmation modal
    const deleteBtn = screen.getByText('Delete');
    fireEvent.click(deleteBtn);
    expect(handleDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Delete Event')).toBeInTheDocument();

    // Confirm delete in the confirmation modal
    const confirmDeleteBtn = screen.getAllByText('Delete')[1];
    fireEvent.click(confirmDeleteBtn);
    expect(handleDelete).toHaveBeenCalled();

    // Submit button enabled because title has text and shows 'Update'
    const updateBtn = screen.getByText('Update');
    expect(updateBtn).toBeInTheDocument();
    expect(updateBtn.closest('button')).not.toBeDisabled();
  });

  it('keeps a refused date with its error and blocks the submit, with the real date field', async () => {
    vi.resetModules();
    vi.doUnmock('@/components/molecules/date-field');
    const handleSubmit = vi.fn();
    const clearError = vi.fn();
    vi.doMock('@/hooks/calendar/useCalendarEventModal', () => ({
      useCalendarEventModal: () => ({
        isModalOpen: true,
        closeModal: vi.fn(),
        modalEventToEdit: null,
        formData: {
          title: 'Entretien Doctolib',
          description: '',
          color: 'blue',
          startDate: '2027-01-12',
          startTime: '09:00',
          endDate: '2027-01-12',
          endTime: '10:00',
        },
        setFormData: vi.fn(),
        errorMessage: '',
        handleSubmit,
        handleDelete: vi.fn(),
        clearError,
      }),
    }));
    const CalendarModal = (await import('./index')).default;
    render(<CalendarModal />);

    const start = screen.getByLabelText('Start');
    expect(start).toHaveValue('01/12/2027');
    fireEvent.change(start, { target: { value: '02312027' } });
    expect(start).toHaveAttribute('aria-invalid', 'true');
    // A form error left by an earlier submit is cleared as soon as the date
    // is refused, and again on submit.
    expect(clearError).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Create'));
    expect(handleSubmit).not.toHaveBeenCalled();
    expect(start).toHaveFocus();
    expect(clearError).toHaveBeenCalledTimes(2);

    // Fixed: the submit goes through again.
    fireEvent.change(start, { target: { value: '02282027' } });
    fireEvent.click(screen.getByText('Create'));
    expect(handleSubmit).toHaveBeenCalledTimes(1);
  }, 20000);

  it('drops the « end before start » error once a date is refused', async () => {
    vi.resetModules();
    vi.doUnmock('@/components/molecules/date-field');
    const { useState } = await import('react');
    const handleSubmit = vi.fn();
    // Hook with state: the submit sets the form error, clearError drops it.
    vi.doMock('@/hooks/calendar/useCalendarEventModal', () => ({
      useCalendarEventModal: () => {
        const [errorMessage, setError] = useState<string | null>(null);
        return {
          isModalOpen: true,
          closeModal: vi.fn(),
          modalEventToEdit: null,
          formData: {
            title: 'Entretien Doctolib',
            description: '',
            color: 'blue',
            startDate: '2027-01-12',
            startTime: '10:00',
            endDate: '2027-01-12',
            endTime: '09:00',
          },
          setFormData: vi.fn(),
          errorMessage,
          handleSubmit: () => {
            handleSubmit();
            setError('End time must be after start time');
          },
          handleDelete: vi.fn(),
          clearError: () => setError(null),
        };
      },
    }));
    const CalendarModal = (await import('./index')).default;
    render(<CalendarModal />);

    fireEvent.click(screen.getByText('Create'));
    expect(
      screen.getByText('End time must be after start time'),
    ).toBeInTheDocument();

    const end = screen.getByLabelText('End');
    fireEvent.change(end, { target: { value: '02312027' } });
    expect(
      screen.queryByText('End time must be after start time'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Create'));
    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(end).toHaveFocus();
    expect(
      screen.queryByText('End time must be after start time'),
    ).not.toBeInTheDocument();
  }, 20000);

  it('moves the end with the start, keeping the duration', async () => {
    vi.resetModules();
    // The tests above use the real date field; this one types plain days.
    vi.doMock('@/components/molecules/date-field', () => ({
      DateField: (props: any) => (
        <input
          id={props.id}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      ),
    }));
    const { useState } = await import('react');
    vi.doMock('@/hooks/calendar/useCalendarEventModal', () => ({
      useCalendarEventModal: () => {
        const [formData, setFormData] = useState({
          title: 'Entretien Doctolib',
          description: '',
          color: 'blue',
          startDate: '2027-01-12',
          startTime: '09:00',
          endDate: '2027-01-12',
          endTime: '10:30',
        });
        return {
          isModalOpen: true,
          closeModal: vi.fn(),
          modalEventToEdit: null,
          formData,
          setFormData,
          errorMessage: '',
          handleSubmit: vi.fn(),
          handleDelete: vi.fn(),
          clearError: vi.fn(),
        };
      },
    }));
    const CalendarModal = (await import('./index')).default;
    render(<CalendarModal />);

    fireEvent.change(screen.getByLabelText('Start'), {
      target: { value: '2027-01-15' },
    });
    expect(screen.getByLabelText('End')).toHaveValue('2027-01-15');
    expect(screen.getByRole('textbox', { name: 'End time' })).toHaveValue(
      '10:30',
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Start time' }), {
      target: { value: '14:00' },
    });
    expect(screen.getByLabelText('End')).toHaveValue('2027-01-15');
    expect(screen.getByRole('textbox', { name: 'End time' })).toHaveValue(
      '15:30',
    );
  }, 20000);

  const openForm = async (closeModal = vi.fn()) => {
    const CalendarModal = await loadComponentWithMock({
      isModalOpen: true,
      closeModal,
      modalEventToEdit: { id: '1', title: 't' },
      formData: {
        title: 'My title',
        description: '',
        color: 'green',
        startDate: '2025-12-01',
        startTime: '09:00',
        endDate: '2025-12-01',
        endTime: '10:00',
      },
      setFormData: vi.fn(),
      errorMessage: '',
      handleSubmit: vi.fn(),
      handleDelete: vi.fn(),
    });
    render(<CalendarModal />);
    return closeModal;
  };
  const escape = () => fireEvent.keyDown(document, { key: 'Escape' });

  it('is a named dialog that starts on the title and closes on Escape', async () => {
    const closeModal = await openForm();
    expect(
      screen.getByRole('dialog', { name: 'Edit Event' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('input-molecule')).toHaveFocus();
    escape();
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  it('leaves the keyboard to the delete confirmation while it is open', async () => {
    const closeModal = await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const confirmation = screen.getByRole('dialog', { name: 'Delete Event' });
    const [cancel, confirm] = within(confirmation).getAllByRole('button');
    expect(cancel).toHaveFocus();
    // Tab goes round the confirmation, not back to the form behind it.
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(cancel).toHaveFocus();

    escape();
    expect(confirmation).not.toBeInTheDocument();
    expect(closeModal).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    escape();
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  /** The form over a store that opens and closes, as the real one does. */
  const openStoredForm = async (handleDelete = vi.fn()) => {
    const state = { open: true };
    const mockHook = {
      get isModalOpen() {
        return state.open;
      },
      closeModal: vi.fn(),
      modalEventToEdit: { id: '1', title: 't' },
      formData: {
        title: 'My title',
        description: '',
        color: 'green',
        startDate: '2025-12-01',
        startTime: '09:00',
        endDate: '2025-12-01',
        endTime: '10:00',
      },
      setFormData: vi.fn(),
      errorMessage: '',
      handleSubmit: vi.fn(),
      handleDelete,
    };
    const CalendarModal = await loadComponentWithMock(mockHook);
    const { rerender } = render(<CalendarModal />);
    return (open: boolean) => {
      state.open = open;
      rerender(<CalendarModal />);
    };
  };
  const askDelete = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

  it('goes back to Delete when the delete fails', async () => {
    await openStoredForm();
    askDelete();
    const confirmation = screen.getByRole('dialog', { name: 'Delete Event' });
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(confirmation).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
  });

  it('starts on the title again once closed and reopened', async () => {
    const setOpen = await openStoredForm();
    askDelete();
    escape();
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    setOpen(false);
    setOpen(true);
    expect(screen.getByTestId('input-molecule')).toHaveFocus();
  });

  it('names the colours and says which one is chosen', async () => {
    await openForm();
    const colours = within(
      screen.getByRole('group', { name: 'Color' }),
    ).getAllByRole('button');
    expect(colours.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Blue',
      'Green',
      'Red',
      'Purple',
    ]);
    expect(
      screen.getByRole('button', { name: 'Green', pressed: true }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
  });

  it('opens from Tali on any page, without Delete, and only there', async () => {
    const mockHook = {
      isModalOpen: true,
      closeModal: vi.fn(),
      fromTali: true,
      modalEventToEdit: {
        id: 'e1',
        title: 'Alan check-in',
        start: new Date(2027, 0, 15, 14),
        end: new Date(2027, 0, 15, 14, 45),
      },
      formData: {
        title: 'Alan check-in',
        description: '',
        color: 'blue',
        startDate: '2027-01-15',
        startTime: '14:00',
        endDate: '2027-01-15',
        endTime: '14:45',
      },
      setFormData: vi.fn(),
      errorMessage: '',
      clearError: vi.fn(),
      handleSubmit: vi.fn(),
      handleDelete: vi.fn(),
    };
    const CalendarModal = await loadComponentWithMock(mockHook);
    // The agenda page's form stays closed: Tali's one shows.
    const { container } = render(<CalendarModal />);
    expect(container.firstChild).toBeNull();

    render(<CalendarModal host="tali" />);
    expect(screen.getByText('Edit Event')).toBeInTheDocument();
    expect(screen.queryByText('Delete')).toBeNull();
    // Out of Tali's panel, at the end of the page.
    expect(document.body.lastElementChild).toHaveTextContent('Edit Event');
  });
});

export {};
