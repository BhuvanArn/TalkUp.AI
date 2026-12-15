import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NotesEditor from './notes-editor';

// The real hook, with the notes API mocked: the flow goes through the button.
const getUserNotesMock = vi.hoisted(() => vi.fn());
const createNoteMock = vi.hoisted(() => vi.fn());
const updateNoteMock = vi.hoisted(() => vi.fn());

vi.mock('@/services/notes/http', () => ({
  getUserNotes: getUserNotesMock,
  createNote: createNoteMock,
  updateNote: updateNoteMock,
}));

const serverNote = (content: string) => ({
  note_id: 'n1',
  user_id: 'u1',
  interview_id: 'int-1',
  title: 'Simulation notes',
  content,
  color: 'blue',
  is_favorite: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('NotesEditor when the note cannot be looked up', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getUserNotesMock.mockReset().mockRejectedValue(new Error('down'));
    createNoteMock.mockReset().mockResolvedValue(serverNote('<p></p>'));
    updateNoteMock.mockReset().mockResolvedValue(serverNote('<p></p>'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('lets Save look it up again, then merges and saves a single note', async () => {
    sessionStorage.setItem('talkup.simulation.noteDraft:app-1', 'early idea');
    render(<NotesEditor interviewID="int-1" draftScope="app-1" />);
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    // The lookups gave up: an honest status, and Save is the way out.
    expect(getUserNotesMock).toHaveBeenCalledTimes(3);
    expect(
      screen.getByText('The note could not be loaded. Save to try again.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Failed to save')).not.toBeInTheDocument();
    const save = screen.getByRole('button', { name: /^save$/i });
    expect(save).toBeEnabled();
    expect(createNoteMock).not.toHaveBeenCalled();
    expect(updateNoteMock).not.toHaveBeenCalled();

    getUserNotesMock.mockResolvedValue([serverNote('<p>from server</p>')]);
    await act(async () => {
      fireEvent.click(save);
    });

    expect(getUserNotesMock).toHaveBeenCalledTimes(4);
    expect(screen.getByRole('textbox')).toHaveValue(
      'from server\n\nearly idea',
    );
    expect(updateNoteMock).toHaveBeenCalledTimes(1);
    expect(updateNoteMock).toHaveBeenCalledWith('n1', {
      content: expect.stringContaining('early idea'),
    });
    expect(createNoteMock).not.toHaveBeenCalled();
    expect(screen.getByText('Saved')).toBeInTheDocument();

    // Nothing more on the next ticks.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(updateNoteMock).toHaveBeenCalledTimes(1);
    expect(createNoteMock).not.toHaveBeenCalled();
  });
});
