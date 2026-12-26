import {
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { PiBookmarkSimple, PiBookmarkSimpleFill } from 'react-icons/pi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotePage } from './$noteId';

const mocks = vi.hoisted(() => ({
  updateNote: vi.fn(),
  setNote: vi.fn(),
  navigateToNotesList: vi.fn(),
  editorDom: document.createElement('div'),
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
  useRichTextEditor: () => ({ editor: { view: { dom: mocks.editorDom } } }),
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
  useNoteNavigation: () => ({
    navigateToNotesList: mocks.navigateToNotesList,
  }),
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

describe('note page favourite', () => {
  const bookmarkPath = () =>
    screen
      .getByTitle(/favorites/i)
      .querySelector('svg path')
      ?.getAttribute('d');
  const glyphPath = (Glyph: typeof PiBookmarkSimple) =>
    renderToStaticMarkup(<Glyph />).match(/ d="([^"]+)"/)?.[1];

  it('shows a filled bookmark on a favourite note', () => {
    note.is_favorite = true;
    try {
      render(<NotePage />);
      expect(bookmarkPath()).toBe(glyphPath(PiBookmarkSimpleFill));
    } finally {
      note.is_favorite = false;
    }
  });

  it('shows an outline bookmark otherwise', () => {
    render(<NotePage />);
    expect(bookmarkPath()).toBe(glyphPath(PiBookmarkSimple));
  });
});

describe('note page delete dialog', () => {
  it('closes alone on Escape, and the page stays open', async () => {
    vi.clearAllMocks();
    const user = userEvent.setup();
    render(<NotePage />);
    const trash = screen.getByTitle('Delete note');
    await user.click(trash);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trash).toHaveFocus();
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  // In a browser the page renders between the dialog's Escape listener and
  // the page's own: the closed dialog no longer holds it back.
  it('leaves the page on Escape, unless a dialog has used the key', () => {
    vi.clearAllMocks();
    render(<NotePage />);
    const used = createEvent.keyDown(document.body, { key: 'Escape' });
    used.preventDefault();
    fireEvent(document.body, used);
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1);
  });
});

describe('note page editor', () => {
  it('leaves the page on Escape from the text, though the editor marks the key', () => {
    vi.clearAllMocks();
    render(<NotePage />);
    document.body.append(mocks.editorDom);
    mocks.editorDom.addEventListener('keydown', (e) => e.preventDefault(), {
      once: true,
    });
    fireEvent.keyDown(mocks.editorDom, { key: 'Escape' });
    mocks.editorDom.remove();
    expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1);
  });
});

describe('note page title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateNote.mockResolvedValue({});
  });

  it('opens the field when the title is clicked, focused, and saves on Enter', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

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
    // The field closes and the focus goes back to the title, not the page.
    // (`setNote` is mocked: the page still shows the loaded title.)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: note.title })).toHaveFocus(),
    );
  });

  it('opens from the keyboard, and Escape cancels without saving', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    screen.getByRole('button', { name: note.title }).focus();
    await user.keyboard('{Enter}');

    const field = screen.getByRole('textbox', { name: 'Note title' });
    expect(field).toHaveFocus();
    await user.type(field, ' annulé');
    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('textbox', { name: 'Note title' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: note.title })).toHaveFocus();
    expect(mocks.updateNote).not.toHaveBeenCalled();
    // Escape closed the field only: the page stays open.
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  it('saves once when the field is left for another control', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('button', { name: note.title }));
    await user.type(
      screen.getByRole('textbox', { name: 'Note title' }),
      ' 2027',
    );
    const share = screen.getByRole('button', { name: 'Share' });
    await user.click(share);

    await waitFor(() =>
      expect(mocks.updateNote).toHaveBeenCalledWith('n1', {
        title: 'Questions pour Datadog 2027',
      }),
    );
    expect(mocks.updateNote).toHaveBeenCalledTimes(1);
    // The focus stays where the user put it.
    expect(share).toHaveFocus();
  });

  it('keeps the pencil, which opens the same field', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('button', { name: 'Edit note name' }));
    expect(screen.getByRole('textbox', { name: 'Note title' })).toHaveFocus();
  });
});
