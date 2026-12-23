import { API_ROUTES } from '../api';
import axiosInstance from '../axiosInstance';

/** The link that lets anyone read a note. */
export interface NoteShare {
  token: string;
}

/** What that link shows: nothing about who wrote it. */
export interface SharedNote {
  title: string;
  content: string;
  updated_at: string;
}

/** The dialog waits for a change of the link: it must end, even badly. */
const CHANGE_TIMEOUT = { timeout: 15_000 };

const shareUrl = (noteId: string) => `${API_ROUTES.notes}/${noteId}/share`;

/** The note's link, null when it is not shared. */
export const getNoteShare = async (
  noteId: string,
): Promise<NoteShare | null> => {
  const { data } = await axiosInstance.get<{ share: NoteShare | null }>(
    shareUrl(noteId),
  );
  return data.share;
};

/** Creates the link, or gives the existing one. */
export const createNoteShare = async (noteId: string): Promise<NoteShare> => {
  const { data } = await axiosInstance.post<NoteShare>(
    shareUrl(noteId),
    undefined,
    CHANGE_TIMEOUT,
  );
  return data;
};

/** Removes the link: nobody can read the note through it any more. */
export const deleteNoteShare = async (noteId: string): Promise<void> => {
  await axiosInstance.delete(shareUrl(noteId), CHANGE_TIMEOUT);
};

/** 32 random bytes in base64url, as the server makes them. */
const TOKEN_PATTERN = /^[\w-]{43}$/;

/** The note behind a link, null when the link opens nothing (any more). */
export const getSharedNote = async (
  token: string,
): Promise<SharedNote | null> => {
  if (!TOKEN_PATTERN.test(token)) return null;
  const { data, status } = await axiosInstance.get<SharedNote>(
    `${API_ROUTES.sharedNotes}/${token}`,
    {
      timeout: 15_000,
      validateStatus: (code) => code === 200 || code === 404,
    },
  );
  return status === 404 ? null : data;
};

/**
 * The page anyone can read the note on. The token comes after the `#`: the
 * browser keeps that part, so it reaches neither the logs of the web server
 * nor the sites the note links to.
 */
export const sharedNoteUrl = (token: string): string =>
  `${window.location.origin}/shared-note#${token}`;
