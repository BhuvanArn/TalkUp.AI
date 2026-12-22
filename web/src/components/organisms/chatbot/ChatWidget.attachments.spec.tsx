import { AskTali } from '@/components/organisms/sidebar/AskTali';
import {
  createTaliConversation,
  deleteTaliAttachment,
  getTaliConversation,
  listTaliContextSources,
  listTaliConversations,
  uploadTaliAttachment,
} from '@/services/tali/http';
import { TaliHttpError, streamTali } from '@/services/tali/stream';
import type {
  TaliAttachment,
  TaliAttachmentUploadItem,
  TaliStreamEvent,
} from '@/services/tali/types';
import useTaliStore from '@/stores/useTaliStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatWidget as Panel } from './ChatWidget';

const ChatWidget = () => (
  <>
    <AskTali />
    <Panel />
  </>
);

const render = (ui: React.ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

vi.mock('@/services/tali/http', () => ({
  createTaliConversation: vi.fn(),
  getTaliConversation: vi.fn(),
  listTaliConversations: vi.fn(),
  listTaliContextSources: vi.fn(),
  deleteTaliConversation: vi.fn(),
  deleteTaliHistory: vi.fn(),
  uploadTaliAttachment: vi.fn(),
  deleteTaliAttachment: vi.fn(),
}));

vi.mock('@/services/tali/stream', async (importActual) => ({
  ...(await importActual<typeof import('@/services/tali/stream')>()),
  streamTali: vi.fn(),
}));

vi.mock('@tanstack/react-router', async (importActual) => ({
  ...(await importActual<typeof import('@tanstack/react-router')>()),
  useRouterState: ({
    select,
  }: {
    select: (s: { location: { pathname: string } }) => unknown;
  }) => select({ location: { pathname: '/applications' } }),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock('@/hooks/ui/useChatContext', () => ({
  useChatContext: vi.fn(() => undefined),
}));

vi.mock('@/services/applications/hooks', () => ({
  APPLICATIONS_QUERY_KEY: ['applications'],
  useApplications: vi.fn(() => ({ data: [] })),
}));

const mockedUpload = vi.mocked(uploadTaliAttachment);
const mockedDelete = vi.mocked(deleteTaliAttachment);
const mockedStream = vi.mocked(streamTali);
const mockedGet = vi.mocked(getTaliConversation);

const grid: TaliAttachment = {
  attachmentId: 'f1',
  kind: 'pdf',
  fileName: 'Grille.pdf',
  pages: 4,
  pagesRead: null,
  readBy: 'text',
  truncated: false,
};
const shot: TaliAttachment = {
  attachmentId: 'f2',
  kind: 'image',
  fileName: 'capture.png',
  pages: null,
  pagesRead: null,
  readBy: 'vision',
  truncated: false,
};

const ready = (attachment: TaliAttachment): TaliAttachmentUploadItem => ({
  fileName: attachment.fileName,
  status: 'ready',
  attachment,
});

const pdf = (name = 'Grille.pdf', size = 1000) =>
  new File([new Uint8Array(size)], name, { type: 'application/pdf' });
const png = (name = 'capture.png') =>
  new File([new Uint8Array(10)], name, { type: 'image/png' });

const answer: TaliStreamEvent[] = [
  {
    type: 'message.start',
    data: { userMessageId: 'u1', assistantMessageId: 'm1' },
  },
  { type: 'text.delta', data: { text: 'Done.' } },
  { type: 'message.end', data: { status: 'complete' } },
];

const streamOf = (events: TaliStreamEvent[]) =>
  async function* () {
    for (const event of events) yield event;
  };

/** An upload the test ends by hand: `progress`, then `resolve` or `reject`. */
const pendingUpload = () => {
  let resolve!: (item: TaliAttachmentUploadItem) => void;
  let reject!: (error: unknown) => void;
  let progress: ((part: number) => void) | undefined;
  mockedUpload.mockImplementationOnce((_file, options) => {
    progress = options?.onProgress;
    return new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
  });
  return {
    resolve: (item: TaliAttachmentUploadItem) => act(() => resolve(item)),
    reject: (error: unknown) => act(() => reject(error)),
    progress: (part: number) => act(() => progress?.(part)),
  };
};

const axiosError = (status: number, data: unknown) =>
  new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe('ChatWidget: files', () => {
  beforeEach(() => {
    vi.mocked(listTaliConversations).mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    vi.mocked(listTaliContextSources).mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    vi.mocked(createTaliConversation).mockResolvedValue({
      conversationId: 'c1',
      createdAt: '2026-12-10T10:00:00.000Z',
    });
    mockedDelete.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    act(() =>
      useTaliStore.setState({ isOpen: false, conversationId: null, draft: '' }),
    );
  });

  const openChat = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Ask Tali' }));
  const picker = () =>
    document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const pick = (...files: File[]) =>
    fireEvent.change(picker(), { target: { files } });
  const tiles = () =>
    screen.getByRole('list', { name: 'Files of your message' });
  const write = (text: string) =>
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Chat message input' }),
      {
        target: { value: text },
      },
    );
  const sendButton = () => screen.getByRole('button', { name: 'Send message' });

  it('imports from the last row of « Add », which opens the file picker', async () => {
    render(<ChatWidget />);
    openChat();
    const click = vi.spyOn(picker(), 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Add a document' }));
    const row = await screen.findByRole('button', { name: /^Upload a file/ });
    expect(row).toHaveTextContent('PDF, PNG, JPG or WEBP, 10 MB at most');

    fireEvent.click(row);

    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Upload a file/ })).toBeNull();
    expect(picker()).toHaveAttribute('accept', expect.stringContaining('.pdf'));
    // A picker cancelled leaves the focus on the field, not on the page.
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Chat message input' }),
      ).toHaveFocus(),
    );
  });

  it('shows the upload, then the reading, and waits to send until the file is read', async () => {
    const upload = pendingUpload();
    render(<ChatWidget />);
    openChat();
    write('What is in this grid?');
    pick(pdf());

    expect(within(tiles()).getByText('Grille.pdf')).toBeInTheDocument();
    expect(within(tiles()).getByText('Uploading… 0%')).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
    expect(sendButton()).toHaveAccessibleDescription(
      'Tali is still reading a file',
    );

    await upload.progress(1);
    expect(within(tiles()).getByText('Reading…')).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();

    await upload.resolve(ready(grid));
    expect(within(tiles()).getByText('PDF, 4 pages')).toBeInTheDocument();
    expect(sendButton()).toBeEnabled();

    mockedStream.mockImplementationOnce(streamOf(answer));
    fireEvent.click(sendButton());

    await screen.findByText('Done.');
    expect(mockedStream.mock.calls[0][0].body).toMatchObject({
      message: 'What is in this grid?',
      attachmentIds: ['f1'],
    });
    // The tile goes up, above the question, without ×.
    const sent = screen.getByRole('list', {
      name: 'Files sent with this question',
    });
    expect(within(sent).getByText('Grille.pdf')).toBeInTheDocument();
    expect(within(sent).queryByRole('button')).toBeNull();
    expect(
      screen.queryByRole('list', { name: 'Files of your message' }),
    ).toBeNull();
    // And « Tali reads » says Tali can read it again.
    expect(
      screen.getByRole('list', { name: 'Files in this conversation' }),
    ).toHaveTextContent('Grille.pdf');
    expect(
      screen.getByText(
        'Tali can read these files again if your question needs it.',
      ),
    ).toBeInTheDocument();
  });

  it('leaves the files of the message in the card when a suggestion is sent', async () => {
    const upload = pendingUpload();
    render(<ChatWidget />);
    openChat();
    pick(pdf());
    await upload.progress(1);

    // A file still read does not hold the suggestion back: it is not sent.
    mockedStream.mockImplementationOnce(streamOf(answer));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Send: Prepare for my next interview',
      }),
    );

    await screen.findByText('Done.');
    expect(mockedStream.mock.calls[0][0].body).toEqual({
      message: 'Prepare for my next interview',
    });
    // The file waits for the user's own message.
    await upload.resolve(ready(grid));
    expect(within(tiles()).getByText('Grille.pdf')).toBeInTheDocument();
    expect(
      screen.queryByRole('list', { name: 'Files sent with this question' }),
    ).toBeNull();
  });

  it('says an image is being described', async () => {
    const upload = pendingUpload();
    render(<ChatWidget />);
    openChat();
    pick(png());
    await upload.progress(1);
    expect(
      within(tiles()).getByText('Tali is describing the image…'),
    ).toBeInTheDocument();
    await upload.resolve(ready(shot));
    expect(
      within(tiles()).getByText('Image described by Tali'),
    ).toBeInTheDocument();
  });

  it('refuses a format or a size at once, without uploading', () => {
    render(<ChatWidget />);
    openChat();
    pick(
      new File(['x'], 'pitch.mov', { type: 'video/quicktime' }),
      pdf('Dossier.pdf', 12 * 1024 * 1024),
    );

    expect(
      within(tiles()).getByText('Unsupported format: PDF, PNG, JPG or WEBP.'),
    ).toBeInTheDocument();
    expect(
      within(tiles()).getByText('12 MB: Tali reads files of 10 MB at most.'),
    ).toBeInTheDocument();
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('shows the server’s reason, and sends the message without the file', async () => {
    mockedUpload.mockResolvedValueOnce({
      fileName: 'Portfolio.pdf',
      status: 'failed',
      errorCode: 'pdf.too_many_pages',
    });
    render(<ChatWidget />);
    openChat();
    write('Hi');
    pick(pdf('Portfolio.pdf'));

    expect(
      await within(tiles()).findByText('Over 20 pages: Tali reads 20 at most.'),
    ).toBeInTheDocument();
    mockedStream.mockImplementationOnce(streamOf(answer));
    fireEvent.click(sendButton());
    await screen.findByText('Done.');
    expect(mockedStream.mock.calls[0][0].body).not.toHaveProperty(
      'attachmentIds',
    );
  });

  it.each([
    [axiosError(429, { code: 'tali.rate_limited' }), 'Too many files at once'],
    [axiosError(413, { code: 'file.too_large' }), 'Tali reads files of 10 MB'],
    [new Error('network'), 'The upload failed'],
  ])('says why an upload failed (%#)', async (error, text) => {
    mockedUpload.mockRejectedValueOnce(error);
    render(<ChatWidget />);
    openChat();
    pick(pdf());
    expect(
      await within(tiles()).findByText(new RegExp(text)),
    ).toBeInTheDocument();
  });

  it('takes three files at most, says so, and dims « Upload a file »', async () => {
    mockedUpload.mockImplementation(async (file) =>
      ready({ ...grid, attachmentId: file.name, fileName: file.name }),
    );
    render(<ChatWidget />);
    openChat();
    pick(pdf('1.pdf'), pdf('2.pdf'), pdf('3.pdf'), pdf('4.pdf'));

    await waitFor(() =>
      expect(within(tiles()).getAllByText('PDF, 4 pages')).toHaveLength(3),
    );
    expect(mockedUpload).toHaveBeenCalledTimes(3);
    expect(
      screen.getByText(
        'Tali reads 3 files per message at most: 1 file was not added.',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add a document' }));
    const row = await screen.findByRole('button', { name: /^Upload a file/ });
    expect(row).toHaveAttribute('aria-disabled', 'true');
    expect(row).toHaveTextContent('3 files per message at most: remove one.');
  });

  it('removes a file read, on the server too, and stops an upload', async () => {
    mockedUpload.mockResolvedValueOnce(ready(grid));
    const slow = pendingUpload();
    render(<ChatWidget />);
    openChat();
    pick(pdf(), png());
    await within(tiles()).findByText('PDF, 4 pages');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Grille.pdf' }));
    expect(mockedDelete).toHaveBeenCalledWith('f1');
    const signal = mockedUpload.mock.calls[1][1]?.signal;
    fireEvent.click(screen.getByRole('button', { name: 'Remove capture.png' }));
    expect(signal?.aborted).toBe(true);
    await slow.reject(new DOMException('aborted', 'AbortError'));
    expect(
      screen.queryByRole('list', { name: 'Files of your message' }),
    ).toBeNull();
    expect(
      screen.getByRole('textbox', { name: 'Chat message input' }),
    ).toHaveFocus();
  });

  it('gives the files back as errors when a file is no longer there, and keeps the conversation', async () => {
    mockedUpload.mockResolvedValueOnce(ready(grid));
    mockedStream.mockImplementationOnce(() => {
      throw new TaliHttpError(404, 'tali.attachment_not_found');
    });
    act(() => useTaliStore.setState({ conversationId: 'c9' }));
    mockedGet.mockResolvedValue({
      conversationId: 'c9',
      title: 'Hi',
      lastActivityAt: '2026-12-10T10:00:00.000Z',
      messages: [],
    });
    render(<ChatWidget />);
    openChat();
    await waitFor(() => expect(mockedGet).toHaveBeenCalled());
    write('Read it');
    pick(pdf());
    await within(tiles()).findByText('PDF, 4 pages');
    await waitFor(() => expect(sendButton()).toBeEnabled());

    fireEvent.click(sendButton());

    expect(
      await screen.findByText(/One of your files is no longer available/),
    ).toBeInTheDocument();
    // Ready again, it would be refused again: it is to be removed.
    expect(within(tiles()).getByText('Grille.pdf')).toBeInTheDocument();
    expect(
      within(tiles()).getByText(
        'File no longer available: remove it, then upload it again.',
      ),
    ).toBeInTheDocument();
    expect(within(tiles()).queryByText('PDF, 4 pages')).toBeNull();
    expect(
      screen.getByRole('textbox', { name: 'Chat message input' }),
    ).toHaveValue('Read it');
    expect(useTaliStore.getState().conversationId).toBe('c9');
  });

  it('takes files dropped anywhere on the panel', async () => {
    mockedUpload.mockResolvedValueOnce(ready(grid));
    render(<ChatWidget />);
    openChat();
    const log = screen.getByRole('log');
    const transfer = { types: ['Files'], files: [pdf()], dropEffect: '' };

    fireEvent.dragEnter(log, { dataTransfer: transfer });
    expect(screen.getByText('Drop your files here')).toBeInTheDocument();
    fireEvent.drop(log, { dataTransfer: transfer });

    expect(screen.queryByText('Drop your files here')).toBeNull();
    expect(
      await within(tiles()).findByText('PDF, 4 pages'),
    ).toBeInTheDocument();
  });

  it('ignores a drag of text, and hides the zone when the drag leaves', () => {
    render(<ChatWidget />);
    openChat();
    const log = screen.getByRole('log');
    fireEvent.dragEnter(log, { dataTransfer: { types: ['text/plain'] } });
    expect(screen.queryByText('Drop your files here')).toBeNull();
    fireEvent.dragEnter(log, { dataTransfer: { types: ['Files'] } });
    fireEvent.dragLeave(log, { dataTransfer: { types: ['Files'] } });
    expect(screen.queryByText('Drop your files here')).toBeNull();
  });

  it('takes an image pasted in the field, and leaves text pastes alone', async () => {
    mockedUpload.mockResolvedValueOnce(ready(shot));
    render(<ChatWidget />);
    openChat();
    const field = screen.getByRole('textbox', { name: 'Chat message input' });

    const clipboard = (files: File[], text = '') => ({
      clipboardData: { files, getData: () => text },
    });
    fireEvent.paste(field, clipboard([]));
    // Word or Excel copy a picture of the text beside it: the text wins.
    fireEvent.paste(field, clipboard([png()], 'A paragraph from Word'));
    expect(mockedUpload).not.toHaveBeenCalled();
    fireEvent.paste(field, clipboard([png()]));

    expect(
      await within(tiles()).findByText('Image described by Tali'),
    ).toBeInTheDocument();
  });

  it('shows the files of a conversation loaded from the server', async () => {
    act(() => useTaliStore.setState({ conversationId: 'c9' }));
    mockedGet.mockResolvedValue({
      conversationId: 'c9',
      title: 'Grid',
      lastActivityAt: '2026-12-10T10:00:00.000Z',
      messages: [
        {
          messageId: 'u1',
          role: 'user',
          content: 'Read these',
          status: 'complete',
          createdAt: '2026-12-10T10:00:00.000Z',
          attachments: [
            { ...grid, readBy: 'ocr', pages: 7, pagesRead: 3 },
            { ...shot, readBy: 'ocr', truncated: true },
          ],
        },
      ],
    });
    render(<ChatWidget />);
    openChat();

    const sent = await screen.findByRole('list', {
      name: 'Files sent with this question',
    });
    expect(
      within(sent).getByText('Scan: pages 1 to 3 read out of 7'),
    ).toBeInTheDocument();
    expect(
      within(sent).getByText('Image: only its text was read, partly read'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Files in this conversation' }),
    ).toHaveTextContent('Grille.pdfcapture.png');
  });
});
