import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouteComponent } from './$noteId';

const mocks = vi.hoisted(() => ({
  updateNote: vi.fn(),
  setNote: vi.fn(),
}));

const note = {
  note_id: 'n1',
  user_id: 'u1',
  title: 'Questions pour Datadog',
  content: '<p>Hello</p>',
  color: 'blue',
  is_favorite: false,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({ useParams: () => ({ noteId: 'n1' }) }),
}));
vi.mock('@tiptap/react', () => ({ EditorContent: () => null }));
vi.mock('@/components/organisms/editor-toolbar', () => ({
  EditorToolbar: () => null,
}));
vi.mock('@/hooks/utils/useRichTextEditor', () => ({
  useRichTextEditor: () => ({ editor: {} }),
}));
vi.mock('@/hooks/notes/useNoteData', () => ({
  useNoteData: () => ({ note, setNote: mocks.setNote, isLoading: false }),
}));
vi.mock('@/hooks/notes/useNoteAutoSave', () => ({
  useNoteAutoSave: () => ({
    saveStatus: 'saved',
    hasUnsavedChanges: { current: false },
    saveNow: vi.fn(),
  }),
}));
vi.mock('@/hooks/notes/useNoteFavorite', () => ({
  useNoteFavorite: () => ({ toggleFavorite: vi.fn() }),
}));
vi.mock('@/hooks/notes/useNoteNavigation', () => ({
  useNoteNavigation: () => ({ navigateToNotesList: vi.fn() }),
}));
vi.mock('@/hooks/notes/useNotesList', () => ({
  useNotesList: () => ({
    updateNoteInList: vi.fn(),
    deleteNoteFromList: vi.fn(),
  }),
}));
vi.mock('@/services/notes/http', () => ({
  updateNote: mocks.updateNote,
  deleteNote: vi.fn(),
}));

describe('note page title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateNote.mockResolvedValue({});
  });

  it('opens the field when the title is clicked, focused, and saves on Enter', async () => {
    const user = userEvent.setup();
    render(<RouteComponent />);

    const title = screen.getByRole('button', { name: note.title });
    expect(title).toHaveAccessibleDescription('Edit note name');
    await user.click(title);

    const field = screen.getByRole('textbox', { name: 'Note title' });
    expect(field).toHaveValue(note.title);
    expect(field).toHaveFocus();

    await user.clear(field);
    await user.type(field, 'Questions pour Doctolib{Enter}');
    await waitFor(() =>
      expect(mocks.updateNote).toHaveBeenCalledWith('n1', {
        title: 'Questions pour Doctolib',
      }),
    );
    expect(mocks.updateNote).toHaveBeenCalledTimes(1);
  });

  it('opens from the keyboard, and Escape cancels without saving', async () => {
    const user = userEvent.setup();
    render(<RouteComponent />);

    screen.getByRole('button', { name: note.title }).focus();
    await user.keyboard('{Enter}');

    const field = screen.getByRole('textbox', { name: 'Note title' });
    expect(field).toHaveFocus();
    await user.type(field, ' annulé');
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(
      screen.queryByRole('textbox', { name: 'Note title' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: note.title }),
    ).toBeInTheDocument();
    expect(mocks.updateNote).not.toHaveBeenCalled();
  });

  it('keeps the pencil, which opens the same field', async () => {
    const user = userEvent.setup();
    render(<RouteComponent />);

    await user.click(screen.getByRole('button', { name: 'Edit note name' }));
    expect(screen.getByRole('textbox', { name: 'Note title' })).toHaveFocus();
  });
});
