import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import NotesEditor from './notes-editor';

const useInterviewNotesMock = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/notes/useInterviewNotes', () => ({
  useInterviewNotes: useInterviewNotesMock,
}));

describe('NotesEditor', () => {
  const setContent = vi.fn();
  const saveNow = vi.fn();

  beforeEach(() => {
    setContent.mockReset();
    saveNow.mockReset();
    useInterviewNotesMock.mockReset().mockReturnValue({
      content: 'loaded text',
      setContent,
      saveStatus: 'saved',
      saveNow,
      isLoaded: true,
    });
  });

  it('passes interviewID to the hook', () => {
    render(<NotesEditor interviewID="int-1" draftScope="app-1" />);
    expect(useInterviewNotesMock).toHaveBeenCalledWith('int-1', 'app-1');
  });

  it('passes null to the hook when interviewID is undefined', () => {
    render(<NotesEditor />);
    expect(useInterviewNotesMock).toHaveBeenCalledWith(null, undefined);
  });

  it('renders hook content in the textarea and calls setContent on typing', () => {
    render(<NotesEditor interviewID="int-1" />);
    const textarea = screen.getByPlaceholderText('Type here...');
    expect(textarea).toHaveValue('loaded text');
    fireEvent.change(textarea, { target: { value: 'new text' } });
    expect(setContent).toHaveBeenCalledWith('new text');
  });

  it('calls saveNow when Save is clicked', () => {
    render(<NotesEditor interviewID="int-1" />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(saveNow).toHaveBeenCalled();
  });

  it('names the icon-only clear button and empties the notes', () => {
    render(<NotesEditor interviewID="int-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear notes' }));
    expect(setContent).toHaveBeenCalledWith('');
  });

  it('says the note will be saved when the interview starts', () => {
    useInterviewNotesMock.mockReturnValue({
      content: 'early idea',
      setContent,
      saveStatus: 'pending',
      saveNow,
    });
    render(<NotesEditor />);
    expect(
      screen.getByText('Saved once the interview starts'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('disables Save until the interview note is loaded', () => {
    useInterviewNotesMock.mockReturnValue({
      content: '',
      setContent,
      saveStatus: 'saved',
      saveNow,
      isLoaded: false,
    });
    render(<NotesEditor interviewID="int-1" />);
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });
});
