import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PiBookmarkSimple, PiBookmarkSimpleFill } from 'react-icons/pi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotePage, Route } from './$noteId';

const mocks = vi.hoisted(() => ({
  updateNote: vi.fn(),
  setNote: vi.fn(),
  saveNow: vi.fn(async () => true),
  unsaved: { current: false },
  navigateToNotesList: vi.fn(),
  useNoteNavigation: vi.fn(),
  noteData: {} as { note?: null },
  share: { data: null as { token: string } | null },
  autoSave: { saveStatus: 'saved', savedAt: undefined as string | undefined },
  isLoading: vi.fn(() => false),
}));
let search: { applicationId?: string; kind?: string } = {};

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
  createFileRoute: () => (options: object) => ({
    options,
    useParams: () => ({ noteId: 'n1' }),
    useSearch: () => search,
  }),
  Link: ({
    children,
    to,
    search,
    onClick,
  }: ComponentProps<'a'> & { to: string; search: Record<string, string> }) => (
    <a href={`${to}?${new URLSearchParams(search)}`} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock('@tiptap/react', () => ({
  // Like ProseMirror, which marks every Escape as handled.
  EditorContent: () => (
    <div
      className="ProseMirror"
      role="textbox"
      aria-label="text"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.preventDefault();
      }}
    />
  ),
}));
vi.mock('@/components/organisms/editor-toolbar', () => ({
  EditorToolbar: () => null,
}));
vi.mock('@/hooks/utils/useRichTextEditor', () => ({
  useRichTextEditor: () => ({ editor: { getHTML: () => '<p>Hello</p>' } }),
}));
vi.mock('@/hooks/notes/useNoteData', () => ({
  useNoteData: () => ({
    note,
    setNote: mocks.setNote,
    isLoading: mocks.isLoading(),
    ...mocks.noteData,
  }),
}));
vi.mock('@/hooks/notes/useNoteAutoSave', () => ({
  useNoteAutoSave: () => ({
    ...mocks.autoSave,
    hasUnsavedChanges: mocks.unsaved,
    saveNow: mocks.saveNow,
  }),
}));
vi.mock('@/hooks/notes/useNoteFavorite', () => ({
  useNoteFavorite: () => ({ toggleFavorite: vi.fn() }),
}));
vi.mock('@/hooks/notes/useNoteNavigation', () => ({
  useNoteNavigation: mocks.useNoteNavigation.mockReturnValue({
    navigateToNotesList: mocks.navigateToNotesList,
  }),
}));
vi.mock('@/hooks/notes/useNoteShare', () => ({
  useNoteShare: () => ({ query: mocks.share }),
}));
vi.mock('@/components/organisms/note-share-dialog', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog">
      <button onClick={onClose}>close</button>
    </div>
  ),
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

describe('note page title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateNote.mockResolvedValue({});
  });

  it('has one main heading while it loads and while the title is edited', async () => {
    const user = userEvent.setup();
    const heading = () => screen.getByRole('heading', { level: 1 });
    mocks.isLoading.mockReturnValueOnce(true);
    const { unmount } = render(<NotePage />);
    expect(heading()).toHaveTextContent('Note');
    unmount();

    render(<NotePage />);
    await user.click(screen.getByRole('button', { name: note.title }));
    expect(heading()).toHaveTextContent(note.title);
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

describe('note page: sharing and going back (#377)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    search = {};
    mocks.share.data = null;
    mocks.noteData = {};
    mocks.unsaved.current = false;
    mocks.updateNote.mockReset().mockResolvedValue({});
    window.history.replaceState(null, '', '/notes/n1');
    mocks.autoSave = { saveStatus: 'saved', savedAt: undefined };
  });

  it('opens the sharing, and Escape there does not leave the note', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'close' }));
    await user.keyboard('{Escape}');
    expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1);
  });

  it('reads that list from the address, and starts afresh for another note', () => {
    // `remountDeps`: without it, what is typed in a note could be saved in the
    // next one.
    const { remountDeps, validateSearch } = Route.options as unknown as {
      remountDeps: (from: { params: { noteId: string } }) => unknown;
      validateSearch: (search: object) => object;
    };

    expect(remountDeps({ params: { noteId: 'n2' } })).toBe('n2');
    expect(validateSearch({ applicationId: 'app-1', kind: 'x' })).toEqual({
      applicationId: 'app-1',
    });
  });

  it('leaves on Escape from the text too', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('textbox', { name: 'text' }));
    await user.keyboard('{Escape}');

    expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to what is open over the note, or beside it', async () => {
    const user = userEvent.setup();
    render(
      <>
        <NotePage />
        <input aria-label="beside" />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Change note color' }));
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('button', { name: /select blue/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Change note color' }),
    ).toHaveFocus();

    await user.click(screen.getByRole('textbox', { name: 'beside' }));
    await user.keyboard('{Escape}');
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  it('lets Escape cancel a word being composed', () => {
    render(<NotePage />);
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  it('says so instead of leaving when the text cannot be saved', async () => {
    mocks.saveNow.mockResolvedValueOnce(false);
    mocks.unsaved.current = true;
    mocks.autoSave = { saveStatus: 'error', savedAt: undefined };
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('link', { name: 'My Notes' }));
    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent(/not saved/);
    // Escape works from the bottom of a long note: it must be seen there too.
    expect(message.closest('.sticky')).not.toBeNull();
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();

    // The second click of a double click is not an answer to it.
    await user.click(screen.getByRole('link', { name: 'My Notes' }));
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();

    const later = Date.now() + 1000;
    const now = vi.spyOn(Date, 'now').mockReturnValue(later);
    await user.click(screen.getByRole('link', { name: 'My Notes' }));
    now.mockRestore();
    expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1);
  });

  it('tries a title that failed again before going back', async () => {
    mocks.updateNote.mockRejectedValueOnce(new Error('offline'));
    const consoleError = vi.spyOn(console, 'error').mockReturnValue();
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('button', { name: note.title }));
    await user.type(screen.getByRole('textbox', { name: 'Note title' }), ' 2');
    await user.click(screen.getByRole('textbox', { name: 'text' }));
    await waitFor(() => expect(mocks.updateNote).toHaveBeenCalledTimes(1));
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();

    // Escape too, with the title field still open.
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1),
    );
    expect(mocks.updateNote).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('leaves once for a key held down', () => {
    render(<NotePage />);
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  it('stays when something is opened, or another page asked, during the save', async () => {
    const user = userEvent.setup();
    let save: (isSaved: boolean) => void = () => undefined;
    const slowly = () =>
      mocks.saveNow.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          save = resolve;
        }),
      );
    mocks.unsaved.current = true;
    render(<NotePage />);
    const back = screen.getByRole('link', { name: 'My Notes' });

    slowly();
    await user.click(back);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await act(async () => save(true));
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'close' }));

    slowly();
    await user.click(back);
    window.history.replaceState(null, '', '/agenda');
    await act(async () => save(true));
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();
  });

  it('leaves the focus where it went before the colours closed', async () => {
    const user = userEvent.setup();
    render(<NotePage />);

    let store: (note: object) => void = () => undefined;
    mocks.updateNote.mockReturnValueOnce(
      new Promise((resolve) => {
        store = resolve;
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Change note color' }));
    await user.click(screen.getByRole('button', { name: /select green/i }));
    // The picker closes once the colour is stored: the person moved on.
    const back = screen.getByRole('link', { name: 'My Notes' });
    back.focus();
    await act(async () => store({}));

    expect(
      screen.queryByRole('button', { name: /select green/i }),
    ).not.toBeInTheDocument();
    expect(back).toHaveFocus();
  });

  it('opens the list in another tab without leaving the note', () => {
    mocks.unsaved.current = true;
    render(<NotePage />);

    const isFollowed = fireEvent.click(
      screen.getByRole('link', { name: 'My Notes' }),
      { ctrlKey: true },
    );
    expect(isFollowed).toBe(true);
    expect(mocks.saveNow).not.toHaveBeenCalled();
  });

  it('saves what was just typed before going back', async () => {
    let save: (isSaved: boolean) => void = () => undefined;
    mocks.saveNow.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        save = resolve;
      }),
    );
    mocks.unsaved.current = true;
    const user = userEvent.setup();
    render(<NotePage />);

    await user.click(screen.getByRole('link', { name: 'My Notes' }));
    expect(mocks.saveNow).toHaveBeenCalledTimes(1);
    expect(mocks.navigateToNotesList).not.toHaveBeenCalled();

    save(true);
    await waitFor(() =>
      expect(mocks.navigateToNotesList).toHaveBeenCalledTimes(1),
    );
  });

  it('says that the note is shared', () => {
    mocks.share.data = { token: 't' };
    render(<NotePage />);

    expect(screen.getByRole('button', { name: 'Shared' })).toBeInTheDocument();
  });

  it('goes back to the list the note was opened from', () => {
    search = { applicationId: 'app-1', kind: 'application' };
    render(<NotePage />);

    expect(
      screen.getByRole('link', { name: 'Notes for the application' }),
    ).toHaveAttribute('href', '/notes?applicationId=app-1&kind=application');
    // Escape too.
    expect(mocks.useNoteNavigation).toHaveBeenCalledWith(search);
  });

  it('shows typing as being saved, then when it was saved', () => {
    mocks.autoSave = { saveStatus: 'unsaved', savedAt: undefined };
    const { unmount } = render(<NotePage />);
    expect(screen.getByText('Saving...')).toBeInTheDocument();
    expect(screen.getByText(/Changed on Dec 1, 2026/)).toBeInTheDocument();
    unmount();

    mocks.autoSave = { saveStatus: 'saved', savedAt: '2026-12-05T10:00:00Z' };
    render(<NotePage />);
    expect(screen.getByText(/Changed on Dec 5, 2026/)).toBeInTheDocument();
  });

  it('says so when the note cannot be found, with a way back', () => {
    mocks.noteData = { note: null };
    render(<NotePage />);

    expect(
      screen.getByRole('heading', { name: 'This note can’t be opened' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Notes' })).toBeInTheDocument();
  });
});
